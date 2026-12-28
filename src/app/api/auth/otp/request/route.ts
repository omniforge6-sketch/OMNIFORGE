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
import { verifyPublicFormBotProtection } from "@/lib/bot-protection";
import {
  getRequestBaseUrl,
  isMailerConfigured,
  sendEmailOtpMail,
} from "@/lib/mailer";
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

export async function POST(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Authentication service is temporarily unavailable." },
      { status: 503 }
    );
  }

  if (!isMailerConfigured()) {
    return NextResponse.json(
      { error: "Email sign-in is not available right now." },
      { status: 503 }
    );
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const ip = getClientIp(req);
  const ipLimit = await checkRateLimit({
    bucket: "otp_request_ip",
    identifier: ip,
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipLimit.allowed) return ipLimit.response;

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;

  const botCheck = await verifyPublicFormBotProtection(req, parsed.data, {
    formName: "email_otp_request",
    requestId,
  });
  if (!botCheck.allowed) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: botCheck.reason || "Anti-spam verification failed." },
        { status: 400 }
      ),
      startedAtMs,
      requestId
    );
  }

  const email = normalizeEmail(String(parsed.data.email || ""));

  if (!isValidEmailAddress(email)) {
    return NextResponse.json(
      { error: "Please enter a valid email address." },
      { status: 400 }
    );
  }

  const canonicalEmail = canonicalizeEmailForRateLimit(email);
  const emailWindowLimit = await checkRateLimit({
    bucket: "otp_request_canonical_email",
    identifier: canonicalEmail,
    limit: 5,
    windowMs: 15 * 60 * 1000,
  });
  if (!emailWindowLimit.allowed) return emailWindowLimit.response;

  try {
    const challengeId = getOtpChallengeId(email);
    const challengeRef = db.collection("email_otp_challenges").doc(challengeId);
    const nowMs = Date.now();
    const code = generateOtpCode();
    const salt = generateOtpSalt();
    const otpHash = hashOtpCode(code, salt, email, "login");
    const expiresAtMs = nowMs + OTP_TTL_SECONDS * 1000;

    // Transactional cooldown check prevents concurrent bypasses
    const txDecision = await db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(challengeRef);
      if (existingSnap.exists) {
        const existing = existingSnap.data() as { sentAtMs?: number };
        const lastSentMs = Number(existing?.sentAtMs || 0);
        const elapsedSeconds = Math.floor((nowMs - lastSentMs) / 1000);
        if (lastSentMs > 0 && elapsedSeconds < OTP_COOLDOWN_SECONDS) {
          return {
            allowed: false as const,
            retryAfterSeconds: Math.max(1, OTP_COOLDOWN_SECONDS - elapsedSeconds),
          };
        }
      }

      tx.set(challengeRef, {
        email,
        purpose: "login",
        emailBound: true,
        otpHash,
        salt,
        attempts: 0,
        maxAttempts: OTP_MAX_ATTEMPTS,
        locked: false,
        sentAtMs: nowMs,
        expiresAtMs,
        expiresAt: new Date(expiresAtMs + 10 * 60 * 1000),
        createdAt: new Date(nowMs).toISOString(),
      });
      return { allowed: true as const };
    });

    if (!txDecision.allowed) {
      const res = NextResponse.json(
        {
          error: `Please wait ${txDecision.retryAfterSeconds}s before requesting another OTP.`,
          retryAfterSeconds: txDecision.retryAfterSeconds,
        },
        { status: 429 }
      );
      res.headers.set("Retry-After", String(txDecision.retryAfterSeconds));
      return attachObservabilityHeaders(res, startedAtMs, requestId);
    }

    const settings = await getSiteSettings().catch(() => ({ brandName: "OMNIFORGE" }));
    const mailResult = await sendEmailOtpMail({
      email,
      code,
      expirySeconds: OTP_TTL_SECONDS,
      brandName: settings.brandName || "OMNIFORGE",
      appBaseUrl: getRequestBaseUrl(req),
    });

    if (!mailResult.sent) {
      await challengeRef.update({ otpHash: "", locked: true }).catch(() => {});
      logServerEvent("ERROR", "otp_mail_dispatch_failed", {
        requestId,
        route: "/api/auth/otp/request",
        detail: mailResult.error,
      });
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Unable to send verification email. Please try again shortly." },
          { status: 502 }
        ),
        startedAtMs,
        requestId
      );
    }

    const res = NextResponse.json({
      ok: true,
      email,
      expiresInSeconds: OTP_TTL_SECONDS,
      retryAfterSeconds: OTP_COOLDOWN_SECONDS,
    });
    return attachObservabilityHeaders(res, startedAtMs, requestId);
  } catch (err) {
    return safeApiError(err, "Failed to generate verification code.", {
      route: "/api/auth/otp/request",
      req,
      requestId,
    });
  }
}
