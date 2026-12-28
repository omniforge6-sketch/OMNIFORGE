import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { logServerEvent } from "@/lib/server-logger";

const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const IN_PROGRESS_STALE_MS = 60 * 1000;

export function readIdempotencyKey(req: NextRequest | Request): string | null {
  const raw = req.headers.get("idempotency-key")?.trim();
  if (!raw || raw.length > 160) return null;
  if (!/^[A-Za-z0-9._:-]+$/.test(raw)) return null;
  return raw;
}

function buildKeyDocId(scope: string, key: string): string {
  return crypto.createHash("sha256").update(`${scope}:${key}`).digest("hex");
}

export type IdempotencyClaimResult =
  | { proceed: true; docId: string | null }
  | { proceed: false; replayResponse: NextResponse };

export async function claimIdempotencyKey(opts: {
  scope: string;
  key: string | null;
}): Promise<IdempotencyClaimResult> {
  if (!opts.key) {
    return { proceed: true, docId: null };
  }

  const db = getAdminDb();
  if (!db) {
    return { proceed: true, docId: null };
  }

  const docId = buildKeyDocId(opts.scope, opts.key);
  const ref = db.collection("idempotency_keys").doc(docId);
  const nowMs = Date.now();

  try {
    const decision = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (snap.exists) {
        const data = snap.data() as {
          state?: string;
          createdAtMs?: number;
          expiresAtMs?: number;
          status?: number;
          body?: unknown;
        };

        const notExpired = Number(data.expiresAtMs || 0) > nowMs;
        if (data.state === "completed" && notExpired && data.body !== undefined) {
          return {
            action: "replay" as const,
            status: Number(data.status || 200),
            body: data.body,
          };
        }

        if (
          data.state === "in_progress" &&
          nowMs - Number(data.createdAtMs || 0) < IN_PROGRESS_STALE_MS
        ) {
          return { action: "conflict" as const };
        }
      }

      tx.set(ref, {
        scope: opts.scope,
        state: "in_progress",
        createdAtMs: nowMs,
        expiresAtMs: nowMs + DEFAULT_IDEMPOTENCY_TTL_MS,
        expiresAt: new Date(nowMs + DEFAULT_IDEMPOTENCY_TTL_MS),
      });
      return { action: "claimed" as const };
    });

    if (decision.action === "replay") {
      const replayResponse = NextResponse.json(decision.body, {
        status: decision.status,
      });
      replayResponse.headers.set("Idempotency-Replayed", "true");
      return { proceed: false, replayResponse };
    }

    if (decision.action === "conflict") {
      return {
        proceed: false,
        replayResponse: NextResponse.json(
          { error: "A duplicate request is currently in progress." },
          { status: 409 }
        ),
      };
    }

    return { proceed: true, docId };
  } catch (err) {
    logServerEvent("WARN", "idempotency_claim_error", {
      scope: opts.scope,
      error: err instanceof Error ? err.message : String(err),
    });
    return { proceed: true, docId: null };
  }
}

export async function completeIdempotencyKey(
  docId: string | null,
  status: number,
  body: unknown
): Promise<void> {
  if (!docId) return;
  const db = getAdminDb();
  if (!db) return;

  const nowMs = Date.now();
  await db
    .collection("idempotency_keys")
    .doc(docId)
    .set(
      {
        state: "completed",
        status,
        body,
        completedAtMs: nowMs,
        expiresAtMs: nowMs + DEFAULT_IDEMPOTENCY_TTL_MS,
        expiresAt: new Date(nowMs + DEFAULT_IDEMPOTENCY_TTL_MS),
      },
      { merge: true }
    )
    .catch(() => {});
}

export async function releaseIdempotencyKey(docId: string | null): Promise<void> {
  if (!docId) return;
  const db = getAdminDb();
  if (!db) return;
  await db.collection("idempotency_keys").doc(docId).delete().catch(() => {});
}
