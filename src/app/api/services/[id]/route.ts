import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import type { ServiceItem } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("services").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }

    const body = await req.json();
    const updates: Partial<ServiceItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body?.title === "string") updates.title = body.title.trim();
    if (typeof body?.category === "string") updates.category = body.category.trim();
    if (typeof body?.tagline === "string") updates.tagline = body.tagline.trim();
    if (typeof body?.description === "string")
      updates.description = body.description.trim();
    if (typeof body?.icon === "string") updates.icon = body.icon.trim();
    if (
      body?.bentoSpan === "wide" ||
      body?.bentoSpan === "tall" ||
      body?.bentoSpan === "standard"
    ) {
      updates.bentoSpan = body.bentoSpan;
    }
    if (Array.isArray(body?.deliverables)) {
      updates.deliverables = body.deliverables
        .map((d: unknown) => String(d).trim())
        .filter(Boolean);
    }
    if (typeof body?.startingPrice === "string")
      updates.startingPrice = body.startingPrice.trim();
    if (typeof body?.turnaround === "string")
      updates.turnaround = body.turnaround.trim();
    if (typeof body?.mediaUrl === "string") updates.mediaUrl = body.mediaUrl.trim();
    if (body?.mediaType === "image" || body?.mediaType === "video") {
      updates.mediaType = body.mediaType;
    }
    if (Number.isFinite(Number(body?.order))) updates.order = Number(body.order);
    if (typeof body?.published === "boolean") updates.published = body.published;

    await ref.update(updates);
    const updatedSnap = await ref.get();
    const updatedService = {
      id: updatedSnap.id,
      ...(updatedSnap.data() as Omit<ServiceItem, "id">),
    };

    const notificationResult = await triggerOptionalServiceLaunchNotification(
      db,
      req,
      body,
      updatedService,
      user.email
    );

    return NextResponse.json({
      ok: true,
      service: updatedService,
      notificationResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update service.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await db.collection("services").doc(id).delete();
  return NextResponse.json({ ok: true });
}
