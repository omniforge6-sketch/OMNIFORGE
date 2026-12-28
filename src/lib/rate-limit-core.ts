import { isIP } from "node:net";

const MAX_LOCAL_MEMORY_BUCKETS = 5000;
const localFallbackCounters = new Map<string, { count: number; resetAtMs: number }>();

export function extractValidIpCandidate(
  raw?: string | null,
  pickRightmost = false
): string | null {
  if (!raw) return null;
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const ordered = pickRightmost ? [...parts].reverse() : parts;
  for (const part of ordered) {
    if (part.length <= 64 && isIP(part) !== 0) {
      return part;
    }
  }
  return null;
}

/**
 * Resolves the client IP prioritizing platform-verified headers (`x-vercel-forwarded-for`,
 * `x-real-ip`, `cf-connecting-ip`) and taking the rightmost edge-appended IP on `x-forwarded-for`
 * so arbitrary client-prepended `X-Forwarded-For` values cannot spoof limits.
 */
export function resolveClientIpFromHeaders(headers: Headers): string {
  const vercelIp = extractValidIpCandidate(
    headers.get("x-vercel-forwarded-for"),
    true
  );
  if (vercelIp) return vercelIp;

  const realIp = extractValidIpCandidate(headers.get("x-real-ip"));
  if (realIp) return realIp;

  const cfIp = extractValidIpCandidate(headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const forwardedIp = extractValidIpCandidate(
    headers.get("x-forwarded-for"),
    true
  );
  if (forwardedIp) return forwardedIp;

  return "unknown";
}

export function evaluateInMemoryRateLimit(
  docId: string,
  limit: number,
  windowMs: number,
  nowMs = Date.now()
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  if (localFallbackCounters.size >= MAX_LOCAL_MEMORY_BUCKETS) {
    for (const [k, v] of localFallbackCounters.entries()) {
      if (v.resetAtMs <= nowMs) {
        localFallbackCounters.delete(k);
      }
    }
    if (localFallbackCounters.size >= MAX_LOCAL_MEMORY_BUCKETS) {
      const oldestKey = localFallbackCounters.keys().next().value;
      if (oldestKey) localFallbackCounters.delete(oldestKey);
    }
  }

  const current = localFallbackCounters.get(docId);
  if (!current || current.resetAtMs <= nowMs) {
    localFallbackCounters.set(docId, {
      count: 1,
      resetAtMs: nowMs + windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: 0,
    };
  }

  if (current.count >= limit) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((current.resetAtMs - nowMs) / 1000)
    );
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  current.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - current.count),
    retryAfterSeconds: 0,
  };
}
