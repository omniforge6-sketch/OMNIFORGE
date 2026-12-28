import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import {
  consumeRecoveryCode,
  decryptMfaSecret,
  isAdminMfaMandatoryPolicy,
  MFA_COOKIE_NAME,
  verifyTotpCode,
} from "@/lib/admin-mfa";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { sendAdminSecurityAlertEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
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
  if (isAdminMfaMandatoryPolicy()) {
    return attachObservabilityHeaders(
      NextResponse.json(
        {
          error:
            "Administrator 2FA is enforced by server security policy (REQUIRE_ADMIN_MFA=true) and cannot be disabled.",
        },
        { status: 403 }
      ),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "admin-mfa-disable",
    identifier: user.uid,
    limit: 6,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;
  const code = String(body.code || "").replace(/\s+/g, "").trim();
  const recoveryCode = String(body.recoveryCode || "").trim();

  if (!code && !recoveryCode) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Enter a current 6-digit authenticator code or recovery code to disable 2FA." },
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
          error: "2FA is not currently enabled.",
        };
      }

      if (recoveryCode) {
        const recCheck = consumeRecoveryCode({
          rawCode: recoveryCode,
          salt: String(data.recoverySalt || ""),
          uid: user.uid,
          storedHashes: Array.isArray(data.recoveryHashes)
            ? data.recoveryHashes
            : [],
        });
        if (!recCheck.valid) {
          return { ok: false as const, status: 401, error: "Invalid recovery code." };
        }
      } else {
        const secretBase32 = decryptMfaSecret(data.encryptedSecret);
        const totpCheck = verifyTotpCode({
          secretBase32,
          code,
          minValidStepExclusive:
            typeof data.lastVerifiedStep === "number" ? data.lastVerifiedStep : -1,
        });
        if (!totpCheck.valid) {
          return {
            ok: false as const,
            status: 401,
            error: "Invalid authenticator code.",
          };
        }
      }

      tx.set(
        docRef,
        {
          enabled: false,
          encryptedSecret: FieldValue.delete(),
          pendingEncryptedSecret: FieldValue.delete(),
          recoveryHashes: [],
          recoverySalt: "",
          disabledAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      return { ok: true as const };
    });

    if (!txRes.ok) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: txRes.error }, { status: txRes.status }),
        startedAt,
        reqId
      );
    }

    logServerEvent("WARN", "admin_mfa_disabled", {
      requestId: reqId,
      uid: user.uid,
    });

    void sendAdminSecurityAlertEmail({
      email: user.email,
      eventTitle: "Authenticator App 2FA Disabled",
      summary:
        "Two-factor authentication (TOTP) was disabled on your OMNIFORGE Admin account. Re-enable it immediately if you did not request this.",
    });

    const res = NextResponse.json({ ok: true, enabled: false });
    res.cookies.set(MFA_COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    res.headers.set("Cache-Control", "private, no-store, max-age=0");
    return attachObservabilityHeaders(res, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to disable Admin 2FA.", {
      route: "/api/auth/mfa/disable",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
