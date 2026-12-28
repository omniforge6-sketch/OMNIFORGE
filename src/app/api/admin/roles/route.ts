import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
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
    .select("role")
    .limit(50)
    .get();

  if (matchingUsers.empty) return;

  const batch = db.batch();
  matchingUsers.docs.forEach((doc) => {
    batch.update(doc.ref, { role });
  });
  await batch.commit();

  if (auth) {
    await Promise.allSettled(
      matchingUsers.docs.map(async (doc) => {
        const userRecord = await auth.getUser(doc.id);
        await auth.setCustomUserClaims(doc.id, {
          ...(userRecord.customClaims || {}),
          role,
        });
        await auth.revokeRefreshTokens(doc.id);
      })
    );
  }
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      60,
      200
    );

    const [assignmentsSnap, usersSnap] = await Promise.all([
      db
        .collection("role_assignments")
        .select(
          "role",
          "name",
          "title",
          "active",
          "addedBy",
          "createdAt",
          "updatedAt"
        )
        .limit(maxDocs)
        .get(),
      db
        .collection("users")
        .select(
          "email",
          "displayName",
          "photoURL",
          "role",
          "createdAt",
          "lastLoginAt"
        )
        .limit(maxDocs)
        .get(),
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

    return attachObservabilityHeaders(
      NextResponse.json({ assignments, users }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load RBAC lists.", {
      route: "/api/admin/roles:GET",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "admin-roles-mutate",
    identifier: user.uid,
    limit: 40,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const email = normalizeEmail(String(body.email || ""));
    const rawRole = typeof body.role === "string" ? body.role.trim() : "";
    const role = (rawRole || "member") as UserRole;
    const hasName = typeof body.name === "string";
    const name = hasName ? clampString(body.name, 100) : "";
    const hasTitle = typeof body.title === "string";
    const title = hasTitle ? clampString(body.title, 100) : "";
    const active = body.active !== false;

    if (!isValidEmailAddress(email)) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Please enter a valid email address." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    if (!VALID_ROLES.includes(role)) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Invalid role specified." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    // Prevent locking out the last active admin or self-demoting via UI mistake
    if (email === user.email && (role !== "admin" || !active)) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "You cannot demote or deactivate your own active Admin account." },
          { status: 400 }
        ),
        startedAt,
        reqId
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
            .limit(2)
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
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "At least one active Admin must remain on the platform." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    await syncExistingUsersRole(email, active ? role : "client");
    invalidateShowcaseCache();

    logServerEvent("INFO", "admin_role_updated", {
      requestId: reqId,
      actorUid: user.uid,
      targetEmail: email,
      role,
      active,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, assignment: txResult.record }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to save role assignment.", {
      route: "/api/admin/roles:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function DELETE(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "admin-roles-mutate",
    identifier: user.uid,
    limit: 40,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  try {
    const emailParam = req.nextUrl.searchParams.get("email") || "";
    const email = normalizeEmail(emailParam);
    if (!isValidEmailAddress(email)) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Valid email query parameter is required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    if (email === user.email) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "You cannot remove your own Admin entry." },
          { status: 400 }
        ),
        startedAt,
        reqId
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
          .limit(2)
      );
      const remainingAdmins = adminsSnap.docs.filter((d) => d.id !== email);
      if (remainingAdmins.length === 0) {
        return "last_admin" as const;
      }
      tx.delete(ref);
      return "deleted" as const;
    });

    if (txStatus === "not_found") {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Role assignment not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    if (txStatus === "last_admin") {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Cannot delete the last remaining Admin." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    await syncExistingUsersRole(email, "client");
    invalidateShowcaseCache();

    logServerEvent("WARN", "admin_role_removed", {
      requestId: reqId,
      actorUid: user.uid,
      targetEmail: email,
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete role assignment.", {
      route: "/api/admin/roles:DELETE",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
