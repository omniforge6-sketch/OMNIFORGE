import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { AdminNotificationItem } from "@/types/domain";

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
      25,
      100
    );

    const [
      notifSnap,
      pendingServicesCountSnap,
      pendingProductsCountSnap,
      pendingProjectsCountSnap,
    ] = await Promise.all([
      db
        .collection("admin_notifications")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get(),
      db
        .collection("services")
        .where("approvalStatus", "==", "pending")
        .count()
        .get(),
      db
        .collection("products")
        .where("approvalStatus", "==", "pending")
        .count()
        .get(),
      db
        .collection("projects")
        .where("approvalStatus", "==", "pending")
        .count()
        .get(),
    ]);

    const notifications = notifSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AdminNotificationItem, "id">),
    }));

    const pendingServices = pendingServicesCountSnap.data().count;
    const pendingProducts = pendingProductsCountSnap.data().count;
    const pendingProjects = pendingProjectsCountSnap.data().count;

    return attachObservabilityHeaders(
      NextResponse.json({
        notifications,
        pendingCounts: {
          services: pendingServices,
          products: pendingProducts,
          projects: pendingProjects,
          total: pendingServices + pendingProducts + pendingProjects,
        },
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load notifications.", {
      route: "/api/admin/notifications:GET",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function PATCH(req: NextRequest) {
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

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const now = new Date().toISOString();
    if (body.action === "mark_all_read") {
      const unreadSnap = await db
        .collection("admin_notifications")
        .where("status", "==", "unread")
        .limit(450)
        .get();
      if (!unreadSnap.empty) {
        const batch = db.batch();
        unreadSnap.docs.forEach((doc) => {
          batch.update(doc.ref, { status: "read", updatedAt: now });
        });
        await batch.commit();
      }
      return attachObservabilityHeaders(
        NextResponse.json({ ok: true, updated: unreadSnap.size }),
        startedAt,
        reqId
      );
    }

    const id = String(body.id || "").trim();
    const status = String(body.status || "read").trim();
    if (
      !isValidFirestoreId(id) ||
      (status !== "read" && status !== "resolved" && status !== "rejected")
    ) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Valid notification id and target status are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const ref = db.collection("admin_notifications").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Notification not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    await ref.update({
      status,
      updatedAt: now,
      ...(status === "resolved" || status === "rejected"
        ? { resolvedByEmail: authResult.user.email, resolvedAt: now }
        : {}),
    });

    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update notifications.", {
      route: "/api/admin/notifications:PATCH",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
