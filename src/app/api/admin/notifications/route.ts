import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { parseBoundedLimit, parseJsonObject } from "@/lib/validation";
import type { AdminNotificationItem } from "@/types/domain";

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
      25,
      100
    );

    const [notifSnap, pendingServices, pendingProducts, pendingProjects] =
      await Promise.all([
        db
          .collection("admin_notifications")
          .orderBy("createdAt", "desc")
          .limit(maxDocs)
          .get(),
        db
          .collection("services")
          .where("approvalStatus", "==", "pending")
          .select("id")
          .limit(100)
          .get(),
        db
          .collection("products")
          .where("approvalStatus", "==", "pending")
          .select("id")
          .limit(100)
          .get(),
        db
          .collection("projects")
          .where("approvalStatus", "==", "pending")
          .select("id")
          .limit(100)
          .get(),
      ]);

    const notifications = notifSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AdminNotificationItem, "id">),
    }));

    return NextResponse.json({
      notifications,
      pendingCounts: {
        services: pendingServices.size,
        products: pendingProducts.size,
        projects: pendingProjects.size,
        total:
          pendingServices.size + pendingProducts.size + pendingProjects.size,
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load notifications.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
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
        .limit(100)
        .get();
      if (!unreadSnap.empty) {
        const batch = db.batch();
        unreadSnap.docs.forEach((doc) => {
          batch.update(doc.ref, { status: "read", updatedAt: now });
        });
        await batch.commit();
      }
      return NextResponse.json({ ok: true, updated: unreadSnap.size });
    }

    const id = String(body.id || "").trim();
    const status = String(body.status || "read").trim();
    if (!id || (status !== "read" && status !== "resolved" && status !== "rejected")) {
      return NextResponse.json(
        { error: "Valid notification id and target status are required." },
        { status: 400 }
      );
    }

    const ref = db.collection("admin_notifications").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Notification not found." }, { status: 404 });
    }

    await ref.update({
      status,
      updatedAt: now,
      ...(status === "resolved" || status === "rejected"
        ? { resolvedByEmail: authResult.user.email, resolvedAt: now }
        : {}),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update notifications.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
