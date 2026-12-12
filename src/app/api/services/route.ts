import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, isFirebaseAdminConfigured, requireRole, verifyAuthFromRequest } from "@/lib/firebase/admin";
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import type { BentoSpan, ServiceItem } from "@/types/domain";

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

export async function GET(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ services: [] });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ services: [] });

  const includeAll = req.nextUrl.searchParams.get("all") === "true";
  if (includeAll) {
    const user = await verifyAuthFromRequest(req);
    if (!user || (user.role !== "admin" && user.role !== "member")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  }

  try {
    const snap = includeAll
      ? await db.collection("services").get()
      : await db.collection("services").where("published", "==", true).get();

    const services = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceItem, "id">) }))
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));

    return NextResponse.json({ services });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load services.";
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
    const title = String(body?.title || "").trim();
    const category = String(body?.category || title).trim();
    const tagline = String(body?.tagline || "").trim();
    const description = String(body?.description || "").trim();

    if (!title || !tagline) {
      return NextResponse.json(
        { error: "Service title and tagline are required." },
        { status: 400 }
      );
    }

    const bentoSpan: BentoSpan =
      body?.bentoSpan === "wide" || body?.bentoSpan === "tall"
        ? body.bentoSpan
        : "standard";

    const deliverables = Array.isArray(body?.deliverables)
      ? body.deliverables.map((d: unknown) => String(d).trim()).filter(Boolean)
      : [];

    const now = new Date().toISOString();
    const ref = db.collection("services").doc();

    const service: ServiceItem = {
      id: ref.id,
      title,
      slug: toSlug(body?.slug ? String(body.slug) : title) || ref.id,
      category,
      tagline,
      description: description || tagline,
      icon: String(body?.icon || "Layers").trim(),
      bentoSpan,
      deliverables,
      startingPrice: String(body?.startingPrice || "Custom Quote").trim(),
      turnaround: String(body?.turnaround || "2–4 weeks").trim(),
      mediaUrl: String(body?.mediaUrl || "").trim(),
      mediaType: body?.mediaType === "video" ? "video" : "image",
      order: Number.isFinite(Number(body?.order)) ? Number(body.order) : 10,
      published: body?.published !== false,
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(service);
    const notificationResult = await triggerOptionalServiceLaunchNotification(
      db,
      req,
      body,
      service,
      user.email
    );

    return NextResponse.json(
      { ok: true, service, notificationResult },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create service.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
