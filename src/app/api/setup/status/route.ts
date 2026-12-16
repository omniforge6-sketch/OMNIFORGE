import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  getDashboardRoute,
  hasAnyAdminInDb,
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
import { isValidEmailAddress, parseJsonObject } from "@/lib/validation";
import type { RoleAssignment } from "@/types/domain";

export async function GET() {
  const firebaseAdminConfigured = isFirebaseAdminConfigured();
  const hasAdmins = firebaseAdminConfigured ? await hasAnyAdminInDb() : false;

  return NextResponse.json({
    firebaseClientConfigured: isFirebaseClientConfigured(),
    firebaseAdminConfigured,
    cloudinaryConfigured: isCloudinaryConfigured(),
    mailerConfigured: isMailerConfigured(),
    hasAdmins,
  });
}

export async function POST(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json(
      { error: "Firebase Admin SDK must be configured in .env.local first." },
      { status: 503 }
    );
  }

  const adminAuth = getAdminAuth();
  const db = getAdminDb();
  if (!adminAuth || !db) {
    return NextResponse.json({ error: "Firebase Admin unavailable." }, { status: 503 });
  }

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
  } catch {
    return NextResponse.json(
      { error: "Unable to verify existing admin status from Firestore." },
      { status: 503 }
    );
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const idToken = typeof body.idToken === "string" ? body.idToken.trim() : "";
  const seedStarter = Boolean(body.seedStarter);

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
          "Please verify your email address before claiming the Primary Admin role (or sign in with Google).",
      },
      { status: 403 }
    );
  }

  const email = normalizeEmail(decoded.email);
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

    return NextResponse.json({
      ok: true,
      user,
      redirectTo: getDashboardRoute("admin"),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize admin.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
