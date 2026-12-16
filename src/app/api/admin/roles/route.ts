import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  isValidEmailAddress,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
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
        const userRecord = await auth.getUser(doc.id);
        await auth.setCustomUserClaims(doc.id, {
          ...(userRecord.customClaims || {}),
          role,
        });
        await auth.revokeRefreshTokens(doc.id);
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
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      60,
      200
    );

    const [assignmentsSnap, usersSnap] = await Promise.all([
      db.collection("role_assignments").limit(maxDocs).get(),
      db.collection("users").limit(maxDocs).get(),
    ]);

    const assignments = assignmentsSnap.docs
      .map((d) => ({
        email: d.id,
        ...(d.data() as Omit<RoleAssignment, "email">),
      }))
      .sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));

    const users = usersSnap.docs
      .map((d) => ({
        uid: d.id,
        ...(d.data() as Omit<AppUser, "uid">),
      }))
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

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const email = normalizeEmail(String(body.email || ""));
    const rawRole = typeof body.role === "string" ? body.role.trim() : "";
    const role = (rawRole || "member") as UserRole;
    const hasName = typeof body.name === "string";
    const name = hasName ? (body.name as string).trim() : "";
    const hasTitle = typeof body.title === "string";
    const title = hasTitle ? (body.title as string).trim() : "";
    const active = body.active !== false;

    if (!isValidEmailAddress(email)) {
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

    const now = new Date().toISOString();
    const ref = db.collection("role_assignments").doc(email);

    const txResult = await db.runTransaction(async (tx) => {
      if (role !== "admin" || !active) {
        const adminsSnap = await tx.get(
          db
            .collection("role_assignments")
            .where("role", "==", "admin")
            .where("active", "==", true)
            .select("role")
        );
        const remainingAdmins = adminsSnap.docs.filter((d) => d.id !== email);
        if (remainingAdmins.length === 0) {
          return { blocked: true as const };
        }
      }

      const existingSnap = await tx.get(ref);
      const existingData = existingSnap.exists
        ? (existingSnap.data() as RoleAssignment)
        : null;

      const record: RoleAssignment = {
        email,
        role,
        name: hasName ? name || email.split("@")[0] : existingData?.name || email.split("@")[0],
        title: hasTitle
          ? title
          : existingData?.title ||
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

      tx.set(ref, record, { merge: true });
      return { blocked: false as const, record };
    });

    if (txResult.blocked) {
      return NextResponse.json(
        { error: "At least one active Admin must remain on the platform." },
        { status: 400 }
      );
    }

    await syncExistingUsersRole(email, active ? role : "client");
    invalidateShowcaseCache();

    return NextResponse.json({ ok: true, assignment: txResult.record });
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
    if (!isValidEmailAddress(email)) {
      return NextResponse.json(
        { error: "Valid email query parameter is required." },
        { status: 400 }
      );
    }

    if (email === user.email) {
      return NextResponse.json(
        { error: "You cannot remove your own Admin entry." },
        { status: 400 }
      );
    }

    const ref = db.collection("role_assignments").doc(email);
    const txStatus = await db.runTransaction(async (tx) => {
      const targetSnap = await tx.get(ref);
      if (!targetSnap.exists) {
        return "not_found" as const;
      }
      const adminsSnap = await tx.get(
        db
          .collection("role_assignments")
          .where("role", "==", "admin")
          .where("active", "==", true)
          .select("role")
      );
      const remainingAdmins = adminsSnap.docs.filter((d) => d.id !== email);
      if (remainingAdmins.length === 0) {
        return "last_admin" as const;
      }
      tx.delete(ref);
      return "deleted" as const;
    });

    if (txStatus === "not_found") {
      return NextResponse.json({ error: "Role assignment not found." }, { status: 404 });
    }
    if (txStatus === "last_admin") {
      return NextResponse.json(
        { error: "Cannot delete the last remaining Admin." },
        { status: 400 }
      );
    }

    await syncExistingUsersRole(email, "client");
    invalidateShowcaseCache();

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete role assignment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
