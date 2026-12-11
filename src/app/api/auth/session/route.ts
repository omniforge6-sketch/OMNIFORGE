import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getAdminAuth,
  getDashboardRoute,
  isFirebaseAdminConfigured,
  syncUserProfileAndRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";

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

  try {
    const body = await req.json();
    const idToken = typeof body?.idToken === "string" ? body.idToken.trim() : "";

    if (!idToken) {
      return NextResponse.json(
        { error: "Missing Firebase idToken." },
        { status: 400 }
      );
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email) {
      return NextResponse.json(
        { error: "Account must have an email address." },
        { status: 400 }
      );
    }

    const user = await syncUserProfileAndRole({
      uid: decoded.uid,
      email: decoded.email,
      displayName: decoded.name,
      photoURL: decoded.picture,
    });

    const sessionCookie = await adminAuth.createSessionCookie(idToken, {
      expiresIn: FIVE_DAYS_MS,
    });

    const response = NextResponse.json({
      authenticated: true,
      user,
      redirectTo: getDashboardRoute(user.role),
    });

    response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: FIVE_DAYS_MS / 1000,
    });

    return response;
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to verify authentication token.";
    return NextResponse.json({ error: message }, { status: 401 });
  }
}

export async function DELETE() {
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
