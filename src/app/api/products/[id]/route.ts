import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import type { ProductAvailability, ProductItem } from "@/types/domain";

function inferModelFormat(
  url: string,
  explicit?: string
): ProductItem["model3dFormat"] {
  if (
    explicit === "glb" ||
    explicit === "gltf" ||
    explicit === "obj" ||
    explicit === "image3d"
  ) {
    return explicit;
  }
  const lower = url.toLowerCase();
  if (lower.includes(".glb")) return "glb";
  if (lower.includes(".gltf")) return "gltf";
  if (lower.includes(".obj")) return "obj";
  if (url.trim()) return "image3d";
  return "";
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("products").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Product not found." }, { status: 404 });
    }

    const body = await req.json();
    const updates: Partial<ProductItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body?.name === "string") updates.name = body.name.trim();
    if (typeof body?.category === "string") updates.category = body.category.trim();
    if (typeof body?.sku === "string") updates.sku = body.sku.trim();
    if (typeof body?.price === "string") updates.price = body.price.trim();
    if (
      body?.availability === "in_stock" ||
      body?.availability === "made_to_order" ||
      body?.availability === "enterprise_quote"
    ) {
      updates.availability = body.availability as ProductAvailability;
    }
    if (typeof body?.tagline === "string") updates.tagline = body.tagline.trim();
    if (typeof body?.description === "string")
      updates.description = body.description.trim();
    if (Array.isArray(body?.images)) {
      updates.images = body.images
        .map((u: unknown) => String(u).trim())
        .filter(Boolean);
    }
    if (Array.isArray(body?.specs)) {
      updates.specs = body.specs
        .map((s: unknown) => String(s).trim())
        .filter(Boolean);
    }
    if (typeof body?.model3dUrl === "string") {
      const cleanUrl = body.model3dUrl.trim();
      updates.model3dUrl = cleanUrl;
      updates.model3dFormat = inferModelFormat(
        cleanUrl,
        typeof body?.model3dFormat === "string" ? body.model3dFormat : undefined
      );
    } else if (typeof body?.model3dFormat === "string") {
      updates.model3dFormat = inferModelFormat(
        String(snap.data()?.model3dUrl || ""),
        body.model3dFormat
      );
    }
    if (typeof body?.featured === "boolean") updates.featured = body.featured;
    if (typeof body?.published === "boolean") updates.published = body.published;
    if (Number.isFinite(Number(body?.order))) updates.order = Number(body.order);

    await ref.update(updates);
    const updatedSnap = await ref.get();
    return NextResponse.json({
      ok: true,
      product: { id: updatedSnap.id, ...updatedSnap.data() },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update product.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  await db.collection("products").doc(id).delete();
  return NextResponse.json({ ok: true });
}
