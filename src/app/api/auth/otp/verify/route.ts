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
import { isValidEmailAddress, parseJsonObject } from "@/lib/validation";

interface OtpChallengeDoc {
  email: string;
  otpHash: string;
  salt: string;
  attempts?: number;
  maxAttempts?: number;
  expiresAtMs?: number;
}

export async function POST(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured on the server." },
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
          status: 400,
          error: "No active OTP found for this email. Click Send OTP first.",
        };
      }

      const data = snap.data() as OtpChallengeDoc;
      if (Number(data.expiresAtMs || 0) <= nowMs) {
        tx.delete(challengeRef);
        return {
          ok: false as const,
          status: 400,
          error: "This verification code has expired. Please request a new OTP.",
        };
      }

      const maxAttempts = Number(data.maxAttempts || OTP_MAX_ATTEMPTS);
      const currentAttempts = Number(data.attempts || 0);
      if (currentAttempts >= maxAttempts) {
        tx.delete(challengeRef);
        return {
          ok: false as const,
          status: 429,
          error: "Too many invalid attempts. Please request a new OTP code.",
        };
      }

      const valid = verifyOtpHash(otp, data.salt, data.otpHash);
      if (!valid) {
        const nextAttempts = currentAttempts + 1;
        if (nextAttempts >= maxAttempts) {
          tx.delete(challengeRef);
          return {
            ok: false as const,
            status: 401,
            error: "Invalid OTP. Maximum attempts reached—request a new code.",
          };
        }
        tx.update(challengeRef, { attempts: nextAttempts });
        const remaining = maxAttempts - nextAttempts;
        return {
          ok: false as const,
          status: 401,
          error: `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
        };
      }

      tx.delete(challengeRef);
      return { ok: true as const };
    });

    if (!verification.ok) {
      return NextResponse.json(
        { error: verification.error },
        { status: verification.status }
      );
    }

    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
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

    return NextResponse.json({
      ok: true,
      email,
      customToken,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify OTP code.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
