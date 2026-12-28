import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  getBootstrapAdminEmails,
  getDashboardRoute,
  hasAnyAdminInDbStrict,
  isFirebaseAdminConfigured,
  normalizeEmail,
  syncUserProfileAndRole,
} from "@/lib/firebase/admin";
import { isFirebaseClientConfigured } from "@/lib/firebase/client";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isMailerConfigured } from "@/lib/mailer";
import {
  invalidateShowcaseCache,
  seedStarterDataIntoFirestore,
} from "@/lib/firestore-data";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { isValidEmailAddress, parseJsonObject } from "@/lib/validation";
import type { RoleAssignment } from "@/types/domain";

function timingSafeTokenMatch(expected: string, provided: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(provided, "utf8");
  if (a.length === 0 || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  const firebaseAdminConfigured = isFirebaseAdminConfigured();
  let hasAdmins = false;
  if (firebaseAdminConfigured) {
    try {
      hasAdmins = await hasAnyAdminInDbStrict();
    } catch (err) {
      return safeApiError(err, "Unable to inspect admin configuration.", {
        route: "/api/setup/status",
        req,
        status: 503,
        requestId,
      });
    }
  }

  return attachObservabilityHeaders(
    NextResponse.json({
      firebaseClientConfigured: isFirebaseClientConfigured(),
      firebaseAdminConfigured,
      cloudinaryConfigured: isCloudinaryConfigured(),
      mailerConfigured: isMailerConfigured(),
      hasAdmins,
      requiresSetupToken:
        !hasAdmins && Boolean((process.env.SETUP_TOKEN || "").trim()),
    }),
    startedAtMs,
    requestId
  );
}

export async function POST(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Server admin credentials are not configured yet." },
      { status: 503 }
    );
  }

  const adminAuth = getAdminAuth();
  const db = getAdminDb();
  if (!adminAuth || !db) {
    return NextResponse.json({ error: "Database service unavailable." }, { status: 503 });
  }

  const rateLimit = await checkRateLimit({
    bucket: "setup_claim_ip",
    identifier: getClientIp(req),
    limit: 6,
    windowMs: 15 * 60 * 1000,
  });
  if (!rateLimit.allowed) return rateLimit.response;

  try {
    const alreadyHasAdmins = await hasAnyAdminInDbStrict();
    if (alreadyHasAdmins) {
      return NextResponse.json(
        {
          error:
            "Initial admin already exists. Ask an existing Admin to add your email from the Admin Panel.",
        },
        { status: 403 }
      );
    }
  } catch (err) {
    return safeApiError(err, "Unable to verify existing admin status.", {
      route: "/api/setup/status",
      req,
      status: 503,
      requestId,
    });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
  const seedStarter = Boolean(body.seedStarter);
  const providedSetupToken =
    (typeof body.setupToken === "string" ? body.setupToken.trim() : "") ||
    (req.headers.get("x-setup-token") || "").trim();

  if (!idToken) {
    return NextResponse.json(
      { error: "Sign in first to claim the initial Admin account." },
      { status: 400 }
    );
  }

  let decoded;
  try {
    decoded = await adminAuth.verifyIdToken(idToken, true);
  } catch {
    return NextResponse.json(
      { error: "Invalid or expired Firebase authentication token." },
      { status: 401 }
    );
  }

  if (!decoded.email || !isValidEmailAddress(decoded.email)) {
    return NextResponse.json({ error: "Valid email required on account." }, { status: 400 });
  }

  if (decoded.email_verified !== true) {
    return NextResponse.json(
      {
        error:
          "Please verify your email address before claiming the Primary Admin role.",
      },
      { status: 403 }
    );
  }

  const email = normalizeEmail(decoded.email);
  const configuredSetupToken = (process.env.SETUP_TOKEN || "").trim();
  const bootstrapAdmins = getBootstrapAdminEmails();

  // Require authorization via SETUP_TOKEN and/or INITIAL_ADMIN_EMAILS so arbitrary visitors cannot hijack setup
  if (configuredSetupToken) {
    if (!timingSafeTokenMatch(configuredSetupToken, providedSetupToken)) {
      return NextResponse.json(
        { error: "Invalid or missing setup token." },
        { status: 403 }
      );
    }
  } else if (bootstrapAdmins.length > 0) {
    if (!bootstrapAdmins.includes(email)) {
      return NextResponse.json(
        {
          error:
            "This email is not listed in INITIAL_ADMIN_EMAILS for first-time setup.",
        },
        { status: 403 }
      );
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json(
      {
        error:
          "First-time setup in production requires INITIAL_ADMIN_EMAILS or SETUP_TOKEN configured in environment variables.",
      },
      { status: 403 }
    );
  }

  const now = new Date().toISOString();

  try {
    const claimed = await db.runTransaction(async (tx) => {
      const existingAdminSnap = await tx.get(
        db
          .collection("role_assignments")
          .where("role", "==", "admin")
          .where("active", "==", true)
          .select("role")
          .limit(1)
      );
      if (!existingAdminSnap.empty) {
        return false;
      }

      const record: RoleAssignment = {
        email,
        role: "admin",
        name: decoded.name || email.split("@")[0],
        title: "Founder & Primary Admin",
        active: true,
        addedBy: "first-time-setup",
        createdAt: now,
        updatedAt: now,
      };
      tx.set(db.collection("role_assignments").doc(email), record, { merge: true });
      return true;
    });

    if (!claimed) {
      return NextResponse.json(
        { error: "Initial admin was already claimed by another request." },
        { status: 403 }
      );
    }

    const user = await syncUserProfileAndRole({
      uid: decoded.uid,
      email,
      displayName: decoded.name,
      photoURL: decoded.picture,
      emailVerified: true,
    });

    if (seedStarter) {
      await seedStarterDataIntoFirestore(email).catch(() => {});
    }
    invalidateShowcaseCache();

    logServerEvent("INFO", "initial_admin_claimed", {
      requestId,
      uid: decoded.uid,
      email,
      seedStarter,
    });

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        user,
        redirectTo: getDashboardRoute("admin"),
      }),
      startedAtMs,
      requestId
    );
  } catch (err) {
    return safeApiError(err, "Failed to initialize admin account.", {
      route: "/api/setup/status",
      req,
      requestId,
      actorUid: decoded.uid,
    });
  }
}
