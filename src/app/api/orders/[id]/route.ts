import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseJsonObject,
} from "@/lib/validation";
import type { ProductOrderStatus } from "@/types/domain";

const ALLOWED_ORDER_STATUSES = new Set<ProductOrderStatus>([
  "pending_verification",
  "paid",
  "shipped",
  "delivered",
  "cancelled",
]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid order ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req, 8 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("orders").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Order not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    const updates: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.status === "string") {
      if (!ALLOWED_ORDER_STATUSES.has(body.status as ProductOrderStatus)) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Invalid order status." }, { status: 400 }),
          startedAt,
          reqId
        );
      }
      updates.status = body.status;
    }

    if (typeof body.adminNote === "string") {
      updates.adminNote = clampString(body.adminNote, 500);
    }

    await ref.update(updates);
    const updatedSnap = await ref.get();
    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        order: { ...updatedSnap.data(), id: updatedSnap.id },
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update order.", {
      route: "/api/orders/[id]:PATCH",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid order ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const ref = db.collection("orders").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Order not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    await ref.delete();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, id }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete order.", {
      route: "/api/orders/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
