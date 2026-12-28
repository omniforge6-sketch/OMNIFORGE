import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getAdminAuth,
  getAdminDb,
  getDashboardRoute,
  isFirebaseAdminConfigured,
  resolveAdminMfaStatus,
  syncUserProfileAndRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { MFA_COOKIE_NAME } from "@/lib/admin-mfa";
import { getSiteSettings } from "@/lib/firestore-data";
import { getRequestBaseUrl, sendWelcomeEmail } from "@/lib/mailer";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { CSRF_COOKIE_NAME, generateCsrfToken } from "@/lib/security-csrf";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({
        authenticated: false,
        configured: false,
        user: null,
      }),
      startedAtMs,
      requestId
    );
  }

  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return attachObservabilityHeaders(
      NextResponse.json({
        authenticated: false,
        configured: true,
        user: null,
      }),
      startedAtMs,
      requestId
    );
  }

  const mfaStatus = await resolveAdminMfaStatus(req, user);
  const response = NextResponse.json({
    authenticated: true,
    configured: true,
    user: {
      ...user,
      mfaEnabled: mfaStatus.enabled,
      mfaVerified: mfaStatus.verifiedForSession,
      mfaRequired: mfaStatus.requiresVerification,
      mfaEnrollmentRequired: mfaStatus.requiresEnrollment,
    },
    mfaStatus,
    redirectTo: getDashboardRoute(user.role),
  });
  if (!req.cookies.get(CSRF_COOKIE_NAME)?.value) {
    response.cookies.set(CSRF_COOKIE_NAME, generateCsrfToken(), {
      httpOnly: false,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: FIVE_DAYS_MS / 1000,
    });
  }
  return attachObservabilityHeaders(response, startedAtMs, requestId);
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

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return NextResponse.json(
      { error: "Authentication service unavailable." },
      { status: 503 }
    );
  }

  const rateLimit = await checkRateLimit({
    bucket: "auth_session_post",
    identifier: getClientIp(req),
    limit: 30,
    windowMs: 5 * 60 * 1000,
  });
  if (!rateLimit.allowed) return rateLimit.response;

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;
  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";

  if (!idToken) {
    return NextResponse.json(
      { error: "Missing authentication token." },
      { status: 400 }
    );
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch {
    logServerEvent("WARN", "session_id_token_rejected", {
      requestId,
      route: "/api/auth/session:POST",
    });
    return NextResponse.json(
      { error: "Authentication token is invalid or expired." },
      { status: 401 }
    );
  }

  const userRecord = decoded.email
    ? null
    : await adminAuth.getUser(decoded.uid).catch(() => null);
  const resolvedEmail = decoded.email || userRecord?.email || "";

  if (!resolvedEmail) {
    return NextResponse.json(
      { error: "Account must have an email address." },
      { status: 400 }
    );
  }

  try {
    const emailVerified = decoded.email
      ? decoded.email_verified === true
      : userRecord?.emailVerified === true;
    const user = await syncUserProfileAndRole({
      uid: decoded.uid,
      email: resolvedEmail,
      displayName: decoded.name || userRecord?.displayName || undefined,
      photoURL: decoded.picture || userRecord?.photoURL || undefined,
      emailVerified,
    });

    let welcomeEmailSent = false;
    if (user.isNewUser) {
      try {
        const settings = await getSiteSettings();
        const mailResult = await sendWelcomeEmail(
          {
            email: user.email,
            displayName: user.displayName,
            role: user.role,
          },
          settings.brandName || "OMNIFORGE",
          getRequestBaseUrl(req)
        );
        welcomeEmailSent = mailResult.sent;

        if (!mailResult.sent) {
          const db = getAdminDb();
          if (db) {
            await db
              .collection("users")
              .doc(user.uid)
              .set({ welcomeEmailSent: false }, { merge: true });
          }
        }
      } catch {
        // Non-fatal: do not block sign-in if email sending fails
      }
    }

    const existingCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const authAgeSeconds = Math.floor(Date.now() / 1000) - (decoded.auth_time || 0);
    let newSessionCookie: string | null = null;
    let clearStaleCookie = false;

    if (existingCookie) {
      // Ensure stale session cookie cannot linger for a different UID
      try {
        const cookieDecoded = await adminAuth.verifySessionCookie(existingCookie, false);
        if (cookieDecoded.uid !== decoded.uid) {
          clearStaleCookie = true;
        }
      } catch {
        clearStaleCookie = true;
      }
    }

    if (authAgeSeconds < 240 || !existingCookie || clearStaleCookie) {
      try {
        newSessionCookie = await adminAuth.createSessionCookie(idToken, {
          expiresIn: FIVE_DAYS_MS,
        });
      } catch {
        newSessionCookie = null;
      }
    }

    const mfaStatus = await resolveAdminMfaStatus(req, {
      uid: decoded.uid,
      role: user.role,
      authTime: Number(decoded.auth_time || 0),
    });

    logServerEvent("INFO", "user_session_synced", {
      requestId,
      uid: user.uid,
      role: user.role,
      isNewUser: Boolean(user.isNewUser),
    });

    const response = NextResponse.json({
      authenticated: true,
      user: {
        ...user,
        authTime: Number(decoded.auth_time || user.authTime || 0),
        mfaEnabled: mfaStatus.enabled,
        mfaVerified: mfaStatus.verifiedForSession,
        mfaRequired: mfaStatus.requiresVerification,
        mfaEnrollmentRequired: mfaStatus.requiresEnrollment,
      },
      mfaStatus,
      welcomeEmailSent,
      redirectTo: getDashboardRoute(user.role),
    });

    if (newSessionCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, newSessionCookie, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: FIVE_DAYS_MS / 1000,
      });
      response.cookies.set(CSRF_COOKIE_NAME, generateCsrfToken(), {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: FIVE_DAYS_MS / 1000,
      });
    } else if (clearStaleCookie) {
      response.cookies.set(SESSION_COOKIE_NAME, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
      response.cookies.set(CSRF_COOKIE_NAME, "", {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    } else if (!req.cookies.get(CSRF_COOKIE_NAME)?.value) {
      response.cookies.set(CSRF_COOKIE_NAME, generateCsrfToken(), {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: FIVE_DAYS_MS / 1000,
      });
    }

    return attachObservabilityHeaders(response, startedAtMs, requestId);
  } catch (err) {
    return safeApiError(err, "Failed to sync user session.", {
      route: "/api/auth/session",
      req,
      requestId,
      actorUid: decoded.uid,
    });
  }
}

export async function DELETE(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);
  try {
    const adminAuth = getAdminAuth();
    const user = await verifyAuthFromRequest(req);
    if (adminAuth && user?.uid) {
      // Ensure Firebase's 1-second tokensValidAfterTime advances past current token's auth_time
      const nowSec = Math.floor(Date.now() / 1000);
      if (user.authTime && user.authTime >= nowSec) {
        const waitMs = Math.min(1050, Math.max(50, 1020 - (Date.now() % 1000)));
        await new Promise((r) => setTimeout(r, waitMs));
      }
      await adminAuth.revokeRefreshTokens(user.uid).catch(() => {});
      logServerEvent("INFO", "user_signed_out", {
        requestId,
        uid: user.uid,
      });
    }
  } catch {
    // Continue clearing cookie regardless
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(MFA_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  response.cookies.set(CSRF_COOKIE_NAME, "", {
    httpOnly: false,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return attachObservabilityHeaders(response, startedAtMs, requestId);
}
