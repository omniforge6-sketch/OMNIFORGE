import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  getDashboardRoute,
  hasAnyAdminInDb,
  isFirebaseAdminConfigured,
  normalizeEmail,
  syncUserProfileAndRole,
} from "@/lib/firebase/admin";
import { isFirebaseClientConfigured } from "@/lib/firebase/client";
import { isCloudinaryConfigured } from "@/lib/cloudinary";
import { isMailerConfigured } from "@/lib/mailer";
import { seedStarterDataIntoFirestore } from "@/lib/firestore-data";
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

  const alreadyHasAdmins = await hasAnyAdminInDb();
  if (alreadyHasAdmins) {
    return NextResponse.json(
      {
        error:
          "Initial admin already exists. Ask an existing Admin to add your email from the Admin Panel.",
      },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const idToken = typeof body?.idToken === "string" ? body.idToken.trim() : "";
    const seedStarter = Boolean(body?.seedStarter);

    if (!idToken) {
      return NextResponse.json(
        { error: "Sign in first to claim the initial Admin account." },
        { status: 400 }
      );
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    if (!decoded.email) {
      return NextResponse.json({ error: "Email required on account." }, { status: 400 });
    }

    const email = normalizeEmail(decoded.email);
    const now = new Date().toISOString();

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

    await db.collection("role_assignments").doc(email).set(record, { merge: true });

    const user = await syncUserProfileAndRole({
      uid: decoded.uid,
      email,
      displayName: decoded.name,
      photoURL: decoded.picture,
    });

    if (seedStarter) {
      await seedStarterDataIntoFirestore(email);
    }

    return NextResponse.json({
      ok: true,
      user,
      redirectTo: getDashboardRoute("admin"),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to initialize admin.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
