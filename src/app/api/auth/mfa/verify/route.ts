import { NextRequest, NextResponse } from "next/server";
import {
  consumeRecoveryCode,
  createMfaClearanceToken,
  decryptMfaSecret,
  MFA_COOKIE_NAME,
  MFA_SESSION_MAX_AGE_SECONDS,
  verifyTotpCode,
} from "@/lib/admin-mfa";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { sendAdminSecurityAlertEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"], { allowMfaPending: true });
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const [uidLimit, ipLimit] = await Promise.all([
    checkRateLimit({
      bucket: "admin-mfa-verify-uid",
      identifier: user.uid,
      limit: 6,
      windowMs: 15 * 60_000,
    }),
    checkRateLimit({
      bucket: "admin-mfa-verify-ip",
      identifier: getClientIp(req),
      limit: 12,
      windowMs: 15 * 60_000,
    }),
  ]);
  if (!uidLimit.allowed) return attachObservabilityHeaders(uidLimit.response, startedAt, reqId);
  if (!ipLimit.allowed) return attachObservabilityHeaders(ipLimit.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const totpCode = String(body.code || "").replace(/\s+/g, "").trim();
  const recoveryCode = String(body.recoveryCode || "").trim();

  if (!totpCode && !recoveryCode) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Provide your 6-digit authenticator code or a recovery code." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  try {
    const docRef = db.collection("admin_mfa").doc(user.uid);
    const txRes = await db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      const data = snap.exists
        ? (snap.data() as {
            enabled?: boolean;
            encryptedSecret?: string;
            recoverySalt?: string;
            recoveryHashes?: string[];
            lastVerifiedStep?: number;
          })
        : null;

      if (!data?.enabled || !data.encryptedSecret) {
        return {
          ok: false as const,
          status: 400,
          error: "TOTP 2FA is not active on this account.",
        };
      }

      if (recoveryCode) {
        const result = consumeRecoveryCode({
          rawCode: recoveryCode,
          salt: String(data.recoverySalt || ""),
          uid: user.uid,
          storedHashes: Array.isArray(data.recoveryHashes)
            ? data.recoveryHashes
            : [],
        });
        if (!result.valid) {
          return {
            ok: false as const,
            status: 401,
            error: "Invalid or already used recovery code.",
          };
        }
        tx.update(docRef, {
          recoveryHashes: result.remainingHashes,
          lastRecoveryUsedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return {
          ok: true as const,
          usedRecoveryCode: true,
          recoveryCodesRemaining: result.remainingHashes.length,
        };
      }

      const secretBase32 = decryptMfaSecret(data.encryptedSecret);
      const check = verifyTotpCode({
        secretBase32,
        code: totpCode,
        minValidStepExclusive:
          typeof data.lastVerifiedStep === "number" ? data.lastVerifiedStep : -1,
      });

      if (!check.valid) {
        return {
          ok: false as const,
          status: 401,
          error: "Invalid or already used authenticator code. Wait for the next 30s code.",
        };
      }

      tx.update(docRef, {
        lastVerifiedStep: check.matchedStep,
        lastVerifiedAt: new Date().toISOString(),
      });

      return {
        ok: true as const,
        usedRecoveryCode: false,
        recoveryCodesRemaining: Array.isArray(data.recoveryHashes)
          ? data.recoveryHashes.length
          : 0,
      };
    });

    if (!txRes.ok) {
      logServerEvent("WARN", "admin_mfa_verify_failed", {
        requestId: reqId,
        uid: user.uid,
      });
      return attachObservabilityHeaders(
        NextResponse.json({ error: txRes.error }, { status: txRes.status }),
        startedAt,
        reqId
      );
    }

    const mfaToken = createMfaClearanceToken({
      uid: user.uid,
      authTime: user.authTime,
    });

    logServerEvent("INFO", "admin_mfa_verified", {
      requestId: reqId,
      uid: user.uid,
      usedRecoveryCode: txRes.usedRecoveryCode,
    });

    if (txRes.usedRecoveryCode) {
      void sendAdminSecurityAlertEmail({
        email: user.email,
        eventTitle: "Admin Recovery Code Used",
        summary: `A single-use backup recovery code was used to access your OMNIFORGE Admin workspace (${txRes.recoveryCodesRemaining} remaining).`,
      });
    }

    const res = NextResponse.json({
      ok: true,
      verified: true,
      usedRecoveryCode: txRes.usedRecoveryCode,
      recoveryCodesRemaining: txRes.recoveryCodesRemaining,
    });
    res.cookies.set(MFA_COOKIE_NAME, mfaToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: MFA_SESSION_MAX_AGE_SECONDS,
    });
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    return attachObservabilityHeaders(res, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to verify Admin 2FA code.", {
      route: "/api/auth/mfa/verify",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
