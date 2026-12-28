import { NextRequest, NextResponse } from "next/server";
import {
  getOtpChallengeId,
  OTP_MAX_ATTEMPTS,
  verifyOtpHash,
} from "@/lib/auth-otp";
import {
  getAdminAuth,
  getAdminDb,
  isFirebaseAdminConfigured,
  normalizeEmail,
  resolveRoleForEmail,
} from "@/lib/firebase/admin";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  canonicalizeEmailForRateLimit,
  isValidEmailAddress,
  parseJsonObject,
} from "@/lib/validation";

interface OtpChallengeDoc {
  email: string;
  purpose?: string;
  emailBound?: boolean;
  otpHash: string;
  salt: string;
  attempts?: number;
  maxAttempts?: number;
  locked?: boolean;
  sentAtMs?: number;
  expiresAtMs?: number;
}

export async function POST(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Authentication service is temporarily unavailable." },
      { status: 503 }
    );
  }

  const db = getAdminDb();
  const adminAuth = getAdminAuth();
  if (!db || !adminAuth) {
    return NextResponse.json(
      { error: "Authentication service unavailable." },
      { status: 503 }
    );
  }

  const ip = getClientIp(req);
  const ipLimit = await checkRateLimit({
    bucket: "otp_verify_ip",
    identifier: ip,
    limit: 15,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipLimit.allowed) return ipLimit.response;

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;

  const email = normalizeEmail(String(parsed.data.email || ""));
  const otp = String(parsed.data.otp || "").replace(/\s+/g, "").trim();
  const displayNameInput =
    typeof parsed.data.displayName === "string"
      ? parsed.data.displayName.trim().slice(0, 80)
      : "";

  if (!isValidEmailAddress(email)) {
    return NextResponse.json(
      { error: "Please provide a valid email address." },
      { status: 400 }
    );
  }

  const emailVerifyLimit = await checkRateLimit({
    bucket: "otp_verify_canonical_email",
    identifier: canonicalizeEmailForRateLimit(email),
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!emailVerifyLimit.allowed) return emailVerifyLimit.response;

  if (!/^\d{6}$/.test(otp)) {
    return NextResponse.json(
      { error: "Please enter the 6-digit verification code sent to your email." },
      { status: 400 }
    );
  }

  try {
    const challengeRef = db
      .collection("email_otp_challenges")
      .doc(getOtpChallengeId(email));
    const nowMs = Date.now();

    const verification = await db.runTransaction(async (tx) => {
      const snap = await tx.get(challengeRef);
      if (!snap.exists) {
        return {
          ok: false as const,
          status: 401,
          error: "Invalid or expired verification code. Request a new OTP to continue.",
        };
      }

      const data = snap.data() as OtpChallengeDoc;

      // Preserve sentAtMs on expiry/lockout so attackers cannot reset cooldown by triggering invalidation
      if (data.locked || !data.otpHash) {
        return {
          ok: false as const,
          status: 429,
          error: "Too many invalid attempts or code already used. Wait briefly and request a new OTP.",
        };
      }

      if (Number(data.expiresAtMs || 0) <= nowMs) {
        tx.update(challengeRef, { otpHash: "", locked: true });
        return {
          ok: false as const,
          status: 401,
          error: "Invalid or expired verification code. Request a new OTP to continue.",
        };
      }

      const maxAttempts = Number(data.maxAttempts || OTP_MAX_ATTEMPTS);
      const currentAttempts = Number(data.attempts || 0);
      if (currentAttempts >= maxAttempts) {
        tx.update(challengeRef, { otpHash: "", locked: true });
        return {
          ok: false as const,
          status: 429,
          error: "Too many invalid attempts. Wait briefly and request a new OTP code.",
        };
      }

      const valid = verifyOtpHash(
        otp,
        data.salt,
        data.otpHash,
        data.emailBound ? email : "",
        data.purpose || "login"
      );
      if (!valid) {
        const nextAttempts = currentAttempts + 1;
        if (nextAttempts >= maxAttempts) {
          tx.update(challengeRef, { attempts: nextAttempts, otpHash: "", locked: true });
          logServerEvent("WARN", "otp_verification_locked", {
            requestId,
            route: "/api/auth/otp/verify",
            attempts: nextAttempts,
          });
          return {
            ok: false as const,
            status: 429,
            error: "Invalid OTP. Maximum attempts reached—wait briefly and request a new code.",
          };
        }
        tx.update(challengeRef, { attempts: nextAttempts });
        logServerEvent("WARN", "otp_verification_failed", {
          requestId,
          route: "/api/auth/otp/verify",
          attempts: nextAttempts,
        });
        const remaining = maxAttempts - nextAttempts;
        return {
          ok: false as const,
          status: 401,
          error: `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        };
      }

      // Consume OTP cleanly while retaining sentAtMs if needed
      tx.update(challengeRef, { otpHash: "", locked: true });
      return { ok: true as const };
    });

    if (!verification.ok) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: verification.error },
          { status: verification.status }
        ),
        startedAtMs,
        requestId
      );
    }

    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
      if (userRecord.disabled) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Unable to complete sign-in for this account." },
            { status: 403 }
          ),
          startedAtMs,
          requestId
        );
      }
      if (!userRecord.emailVerified || (displayNameInput && !userRecord.displayName)) {
        userRecord = await adminAuth.updateUser(userRecord.uid, {
          emailVerified: true,
          ...(displayNameInput && !userRecord.displayName
            ? { displayName: displayNameInput }
            : {}),
        });
      }
    } catch (lookupErr) {
      const code = (lookupErr as { code?: string })?.code;
      if (code === "auth/user-not-found") {
        userRecord = await adminAuth.createUser({
          email,
          emailVerified: true,
          displayName: displayNameInput || email.split("@")[0],
        });
      } else {
        throw lookupErr;
      }
    }

    const role = await resolveRoleForEmail(email, userRecord.displayName, {
      emailVerified: true,
    });
    const customToken = await adminAuth.createCustomToken(userRecord.uid, { role });

    logServerEvent("INFO", "otp_verification_succeeded", {
      requestId,
      uid: userRecord.uid,
      role,
    });

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        email,
        customToken,
      }),
      startedAtMs,
      requestId
    );
  } catch (err) {
    return safeApiError(err, "Failed to verify OTP code.", {
      route: "/api/auth/otp/verify",
      req,
      requestId,
    });
  }
}
