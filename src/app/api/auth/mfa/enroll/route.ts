import crypto from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import {
  buildTotpOtpAuthUri,
  createMfaClearanceToken,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  MFA_COOKIE_NAME,
  MFA_SESSION_MAX_AGE_SECONDS,
  verifyTotpCode,
} from "@/lib/admin-mfa";
import {
  getAdminDb,
  requireRole,
  resolveAdminMfaStatus,
} from "@/lib/firebase/admin";
import { sendAdminSecurityAlertEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const PENDING_SETUP_TTL_MS = 10 * 60_000;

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

  const rl = await checkRateLimit({
    bucket: "admin-mfa-enroll",
    identifier: user.uid,
    limit: 12,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;
  const action = String(body.action || "start").trim();

  try {
    const currentStatus = await resolveAdminMfaStatus(req, user);
    if (currentStatus.enabled && !currentStatus.verifiedForSession) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Verify your active authenticator code before modifying 2FA." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    const docRef = db.collection("admin_mfa").doc(user.uid);

    if (action === "start") {
      const secret = generateTotpSecret();
      const pendingEncryptedSecret = encryptMfaSecret(secret);
      const otpauthUri = buildTotpOtpAuthUri({
        secret,
        email: user.email,
        issuer: "OMNIFORGE",
      });

      await docRef.set(
        {
          uid: user.uid,
          email: user.email,
          pendingEncryptedSecret,
          pendingCreatedAtMs: Date.now(),
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      const res = NextResponse.json({
        ok: true,
        otpauthUri,
        manualSecret: secret,
        issuer: "OMNIFORGE",
        accountEmail: user.email,
      });
      res.headers.set("Cache-Control", "private, no-store, max-age=0");
      return attachObservabilityHeaders(res, startedAt, reqId);
    }

    if (action === "confirm") {
      const code = String(body.code || "").replace(/\s+/g, "").trim();
      if (!/^\d{6}$/.test(code)) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Enter the 6-digit code from your authenticator app." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }

      const recoveryCodes = generateRecoveryCodes(8);
      const recoverySalt = crypto.randomBytes(16).toString("hex");
      const recoveryHashes = recoveryCodes.map((rc) =>
        hashRecoveryCode(rc, recoverySalt, user.uid)
      );

      const txRes = await db.runTransaction(async (tx) => {
        const snap = await tx.get(docRef);
        const data = snap.exists
          ? (snap.data() as {
              pendingEncryptedSecret?: string;
              pendingCreatedAtMs?: number;
            })
          : null;

        if (!data?.pendingEncryptedSecret) {
          return {
            ok: false as const,
            status: 400,
            error: "No pending 2FA setup found. Start setup again.",
          };
        }

        if (Date.now() - Number(data.pendingCreatedAtMs || 0) > PENDING_SETUP_TTL_MS) {
          return {
            ok: false as const,
            status: 400,
            error: "Setup key expired (10 minute limit). Generate a new 2FA setup key.",
          };
        }

        const secretBase32 = decryptMfaSecret(data.pendingEncryptedSecret);
        const check = verifyTotpCode({ secretBase32, code });
        if (!check.valid) {
          return {
            ok: false as const,
            status: 401,
            error: "Authenticator code did not match. Check device clock and try again.",
          };
        }

        const now = new Date().toISOString();
        tx.set(
          docRef,
          {
            uid: user.uid,
            email: user.email,
            enabled: true,
            encryptedSecret: data.pendingEncryptedSecret,
            recoverySalt,
            recoveryHashes,
            lastVerifiedStep: check.matchedStep,
            pendingEncryptedSecret: FieldValue.delete(),
            pendingCreatedAtMs: FieldValue.delete(),
            enrolledAt: now,
            updatedAt: now,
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

      const mfaToken = createMfaClearanceToken({
        uid: user.uid,
        authTime: user.authTime,
      });

      logServerEvent("INFO", "admin_mfa_enrolled", {
        requestId: reqId,
        uid: user.uid,
      });

      void sendAdminSecurityAlertEmail({
        email: user.email,
        eventTitle: "Authenticator App 2FA Enabled",
        summary:
          "Two-factor authentication (TOTP) was just activated for your OMNIFORGE Admin account. Keep your backup recovery codes in a safe place.",
      });

      const res = NextResponse.json({
        ok: true,
        enabled: true,
        recoveryCodes,
        recoveryCodesRemaining: recoveryCodes.length,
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
    }

    return attachObservabilityHeaders(
      NextResponse.json({ error: "Unsupported enrollment action." }, { status: 400 }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update Admin 2FA enrollment.", {
      route: "/api/auth/mfa/enroll",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
