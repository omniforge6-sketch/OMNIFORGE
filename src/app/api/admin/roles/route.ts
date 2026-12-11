import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import type { AppUser, RoleAssignment, UserRole } from "@/types/domain";

const VALID_ROLES: UserRole[] = ["admin", "member", "client"];

async function syncExistingUsersRole(email: string, role: UserRole) {
  const db = getAdminDb();
  const auth = getAdminAuth();
  if (!db) return;

  const matchingUsers = await db
    .collection("users")
    .where("email", "==", email)
    .get();

  for (const doc of matchingUsers.docs) {
    await doc.ref.update({ role });
    if (auth) {
      try {
        await auth.setCustomUserClaims(doc.id, { role });
      } catch {
        // Ignore if user does not exist in Auth
      }
    }
  }
}

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const [assignmentsSnap, usersSnap] = await Promise.all([
      db.collection("role_assignments").get(),
      db.collection("users").get(),
    ]);

    const assignments = assignmentsSnap.docs
      .map((d) => d.data() as RoleAssignment)
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

    const users = usersSnap.docs
      .map((d) => d.data() as AppUser)
      .sort((a, b) => (b.lastLoginAt || "").localeCompare(a.lastLoginAt || ""));

    return NextResponse.json({ assignments, users });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load RBAC lists.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const body = await req.json();
    const email = normalizeEmail(String(body?.email || ""));
    const role = String(body?.role || "member") as UserRole;
    const name = String(body?.name || "").trim();
    const title = String(body?.title || "").trim();
    const active = body?.active !== false;

    if (!email || !email.includes("@")) {
      return NextResponse.json(
        { error: "Please enter a valid email address." },
        { status: 400 }
      );
    }

    if (!VALID_ROLES.includes(role)) {
      return NextResponse.json({ error: "Invalid role specified." }, { status: 400 });
    }

    // Prevent locking out the last active admin or self-demoting via UI mistake
    if (email === user.email && (role !== "admin" || !active)) {
      return NextResponse.json(
        { error: "You cannot demote or deactivate your own active Admin account." },
        { status: 400 }
      );
    }

    if (role !== "admin" || !active) {
      const adminsSnap = await db
        .collection("role_assignments")
        .where("role", "==", "admin")
        .where("active", "==", true)
        .get();
      const remainingAdmins = adminsSnap.docs.filter((d) => d.id !== email);
      if (remainingAdmins.length === 0) {
        return NextResponse.json(
          { error: "At least one active Admin must remain on the platform." },
          { status: 400 }
        );
      }
    }

    const now = new Date().toISOString();
    const ref = db.collection("role_assignments").doc(email);
    const existingSnap = await ref.get();
    const existingData = existingSnap.exists
      ? (existingSnap.data() as RoleAssignment)
      : null;

    const record: RoleAssignment = {
      email,
      role,
      name: name || existingData?.name || email.split("@")[0],
      title:
        title ||
        existingData?.title ||
        (role === "admin"
          ? "Administrator"
          : role === "member"
            ? "Studio Member"
            : "Client"),
      active,
      addedBy: existingData?.addedBy || user.email,
      createdAt: existingData?.createdAt || now,
      updatedAt: now,
    };

    await ref.set(record, { merge: true });
    await syncExistingUsersRole(email, active ? role : "client");

    return NextResponse.json({ ok: true, assignment: record });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save role assignment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const emailParam = req.nextUrl.searchParams.get("email") || "";
    const email = normalizeEmail(emailParam);
    if (!email) {
      return NextResponse.json({ error: "Missing email query parameter." }, { status: 400 });
    }

    if (email === user.email) {
      return NextResponse.json(
        { error: "You cannot remove your own Admin entry." },
        { status: 400 }
      );
    }

    const adminsSnap = await db
      .collection("role_assignments")
      .where("role", "==", "admin")
      .where("active", "==", true)
      .get();
    const remainingAdmins = adminsSnap.docs.filter((d) => d.id !== email);
    if (remainingAdmins.length === 0) {
      return NextResponse.json(
        { error: "Cannot delete the last remaining Admin." },
        { status: 400 }
      );
    }

    await db.collection("role_assignments").doc(email).delete();
    await syncExistingUsersRole(email, "client");

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete role assignment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
