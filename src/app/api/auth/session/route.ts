import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getAdminAuth,
  getAdminDb,
  getDashboardRoute,
  isFirebaseAdminConfigured,
  syncUserProfileAndRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import { getRequestBaseUrl, sendWelcomeEmail } from "@/lib/mailer";
import { parseJsonObject } from "@/lib/validation";

const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({
      authenticated: false,
      configured: false,
      user: null,
    });
  }

  const user = await verifyAuthFromRequest(req);
  if (!user) {
    return NextResponse.json({
      authenticated: false,
      configured: true,
      user: null,
    });
  }

  return NextResponse.json({
    authenticated: true,
    configured: true,
    user,
    redirectTo: getDashboardRoute(user.role),
  });
}

export async function POST(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK is not configured on the server." },
      { status: 503 }
    );
  }

  const adminAuth = getAdminAuth();
  if (!adminAuth) {
    return NextResponse.json(
      { error: "Firebase Admin Auth unavailable." },
      { status: 503 }
    );
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;
  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";

  if (!idToken) {
    return NextResponse.json(
      { error: "Missing Firebase idToken." },
      { status: 400 }
    );
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify authentication token.";
    return NextResponse.json({ error: message }, { status: 401 });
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

    // createSessionCookie requires auth_time within 5 minutes; on page reloads (>4m), keep existing session valid cleanly
    const existingCookie = req.cookies.get(SESSION_COOKIE_NAME)?.value;
    const authAgeSeconds = Math.floor(Date.now() / 1000) - (decoded.auth_time || 0);
    let newSessionCookie: string | null = null;

    if (authAgeSeconds < 240 || !existingCookie) {
      try {
        newSessionCookie = await adminAuth.createSessionCookie(idToken, {
          expiresIn: FIVE_DAYS_MS,
        });
      } catch {
        // If auth_time exceeded 5 min without a fresh re-auth, Bearer auth still succeeds cleanly
        newSessionCookie = null;
      }
    }

    const response = NextResponse.json({
      authenticated: true,
      user,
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
    }

    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync user session.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const adminAuth = getAdminAuth();
    const user = await verifyAuthFromRequest(req);
    if (adminAuth && user?.uid) {
      await adminAuth.revokeRefreshTokens(user.uid).catch(() => {});
    }
  } catch {
    // Ignore revoke errors during sign-out
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
