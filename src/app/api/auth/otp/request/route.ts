import { NextRequest, NextResponse } from "next/server";
import {
  generateOtpCode,
  generateOtpSalt,
  getOtpChallengeId,
  hashOtpCode,
  OTP_COOLDOWN_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_SECONDS,
} from "@/lib/auth-otp";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  normalizeEmail,
} from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import {
  getRequestBaseUrl,
  isMailerConfigured,
  sendEmailOtpMail,
} from "@/lib/mailer";
import { isValidEmailAddress, parseJsonObject } from "@/lib/validation";

export async function POST(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured on the server." },
      { status: 503 }
    );
  }

  if (!isMailerConfigured()) {
    return NextResponse.json(
      {
        error:
          "Email OTP requires Gmail SMTP credentials (GMAIL_USER & GMAIL_APP_PASSWORD) on the server.",
      },
      { status: 503 }
    );
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const email = normalizeEmail(String(parsed.data.email || ""));

  if (!isValidEmailAddress(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  try {
    const challengeId = getOtpChallengeId(email);
    const challengeRef = db.collection("email_otp_challenges").doc(challengeId);
    const nowMs = Date.now();
    const existingSnap = await challengeRef.get();

    if (existingSnap.exists) {
      const existing = existingSnap.data() as { sentAtMs?: number };
      const lastSentMs = Number(existing?.sentAtMs || 0);
      const elapsedSeconds = Math.floor((nowMs - lastSentMs) / 1000);
      if (lastSentMs > 0 && elapsedSeconds < OTP_COOLDOWN_SECONDS) {
        const retryAfterSeconds = OTP_COOLDOWN_SECONDS - elapsedSeconds;
        return NextResponse.json(
          {
            error: `Please wait ${retryAfterSeconds}s before requesting another OTP.`,
            retryAfterSeconds,
          },
          { status: 429 }
        );
      }
    }

    const code = generateOtpCode();
    const salt = generateOtpSalt();
    const otpHash = hashOtpCode(code, salt);
    const expiresAtMs = nowMs + OTP_TTL_SECONDS * 1000;

    await challengeRef.set({
      email,
      otpHash,
      salt,
      attempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      sentAtMs: nowMs,
      expiresAtMs,
      createdAt: new Date(nowMs).toISOString(),
    });

    const settings = await getSiteSettings().catch(() => ({ brandName: "OMNIFORGE" }));
    const mailResult = await sendEmailOtpMail({
      email,
      code,
      expirySeconds: OTP_TTL_SECONDS,
      brandName: settings.brandName || "OMNIFORGE",
      appBaseUrl: getRequestBaseUrl(req),
    });

    if (!mailResult.sent) {
      await challengeRef.delete().catch(() => {});
      return NextResponse.json(
        { error: mailResult.error || "Failed to send OTP email." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      email,
      expiresInSeconds: OTP_TTL_SECONDS,
      retryAfterSeconds: OTP_COOLDOWN_SECONDS,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to generate email OTP.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
