import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  evaluateInMemoryRateLimit,
  resolveClientIpFromHeaders,
} from "@/lib/rate-limit-core";
import type { BackpressureOverloadError } from "@/lib/resilience";
import { logServerEvent } from "@/lib/server-logger";

export function buildBackpressureResponse(err: BackpressureOverloadError) {
  const res = NextResponse.json(
    {
      error: err.message,
      retryAfterSeconds: err.retryAfterSeconds,
    },
    { status: 503 }
  );
  res.headers.set("Retry-After", String(err.retryAfterSeconds));
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export interface RateLimitOptions {
  bucket: string;
  identifier: string;
  limit: number;
  windowMs: number;
}

export type RateLimitResult =
  | { allowed: true; remaining: number; retryAfterSeconds: 0; response?: undefined }
  | { allowed: false; remaining: 0; retryAfterSeconds: number; response: NextResponse };

export function getClientIp(req: NextRequest | Request): string {
  return resolveClientIpFromHeaders(req.headers);
}

function hashRateLimitKey(bucket: string, identifier: string): string {
  return crypto
    .createHash("sha256")
    .update(`${bucket}:${identifier}`)
    .digest("hex");
}

function buildRateLimitExceededResponse(
  bucket: string,
  retryAfterSeconds: number
): RateLimitResult {
  logServerEvent("WARN", "rate_limit_exceeded", {
    bucket,
    retryAfterSeconds,
  });
  const response = NextResponse.json(
    {
      error: `Too many requests. Please try again in ${retryAfterSeconds}s.`,
      retryAfterSeconds,
    },
    { status: 429 }
  );
  response.headers.set("Retry-After", String(retryAfterSeconds));
  return {
    allowed: false,
    remaining: 0,
    retryAfterSeconds,
    response,
  };
}

export function checkInMemoryFallbackRateLimit(
  docId: string,
  opts: RateLimitOptions,
  nowMs = Date.now()
): RateLimitResult {
  const res = evaluateInMemoryRateLimit(docId, opts.limit, opts.windowMs, nowMs);
  if (!res.allowed) {
    return buildRateLimitExceededResponse(opts.bucket, res.retryAfterSeconds);
  }
  return {
    allowed: true,
    remaining: res.remaining,
    retryAfterSeconds: 0,
  };
}

/**
 * Distributed Firestore-backed fixed-window rate limiter safe for serverless instances.
 * Falls back to a bounded in-memory limiter if Firestore is temporarily unreachable.
 */
export async function checkRateLimit(
  opts: RateLimitOptions
): Promise<RateLimitResult> {
  const docId = hashRateLimitKey(opts.bucket, opts.identifier);
  const db = getAdminDb();
  if (!db) {
    return checkInMemoryFallbackRateLimit(docId, opts);
  }

  const docRef = db.collection("rate_limits").doc(docId);
  const nowMs = Date.now();

  try {
    const result = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      const data = snap.exists
        ? (snap.data() as { count?: number; resetAtMs?: number })
        : null;

      if (!data || !data.resetAtMs || Number(data.resetAtMs) <= nowMs) {
        const nextResetMs = nowMs + opts.windowMs;
        tx.set(docRef, {
          bucket: opts.bucket,
          count: 1,
          resetAtMs: nextResetMs,
          expiresAt: new Date(nextResetMs + 60_000),
          updatedAtMs: nowMs,
        });
        return {
          allowed: true as const,
          remaining: Math.max(0, opts.limit - 1),
          retryAfterSeconds: 0 as const,
        };
      }

      const currentCount = Number(data.count || 0);
      if (currentCount >= opts.limit) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((Number(data.resetAtMs) - nowMs) / 1000)
        );
        return {
          allowed: false as const,
          remaining: 0 as const,
          retryAfterSeconds,
        };
      }

      const nextCount = currentCount + 1;
      tx.update(docRef, {
        count: nextCount,
        updatedAtMs: nowMs,
      });

      return {
        allowed: true as const,
        remaining: Math.max(0, opts.limit - nextCount),
        retryAfterSeconds: 0 as const,
      };
    });

    if (!result.allowed) {
      return buildRateLimitExceededResponse(opts.bucket, result.retryAfterSeconds);
    }

    return result;
  } catch (err) {
    logServerEvent("WARN", "rate_limit_fallback_memory", {
      bucket: opts.bucket,
      error: err instanceof Error ? err.message : String(err),
    });
    return checkInMemoryFallbackRateLimit(docId, opts, nowMs);
  }
}
