import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import type { ProductAvailability, ProductItem } from "@/types/domain";

function toSlug(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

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

export async function GET(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ products: [] });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ products: [] });

  const includeAll = req.nextUrl.searchParams.get("all") === "true";
  if (includeAll) {
    const user = await verifyAuthFromRequest(req);
    if (!user || (user.role !== "admin" && user.role !== "member")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
  }

  try {
    const snap = includeAll
      ? await db.collection("products").get()
      : await db.collection("products").where("published", "==", true).get();

    const products = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProductItem, "id">) }))
      .sort((a, b) => {
        const orderDiff = (a.order ?? 999) - (b.order ?? 999);
        if (orderDiff !== 0) return orderDiff;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      });

    return NextResponse.json({ products });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load products.";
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
    const name = String(body?.name || "").trim();
    const category = String(body?.category || "Enterprise Hardware").trim();
    const tagline = String(body?.tagline || "").trim();

    if (!name || !tagline) {
      return NextResponse.json(
        { error: "Product name and tagline are required." },
        { status: 400 }
      );
    }

    const availability: ProductAvailability =
      body?.availability === "in_stock" ||
      body?.availability === "made_to_order" ||
      body?.availability === "enterprise_quote"
        ? body.availability
        : "enterprise_quote";

    const images = Array.isArray(body?.images)
      ? body.images.map((u: unknown) => String(u).trim()).filter(Boolean)
      : [];

    const specs = Array.isArray(body?.specs)
      ? body.specs.map((s: unknown) => String(s).trim()).filter(Boolean)
      : [];

    const model3dUrl = String(body?.model3dUrl || "").trim();
    const model3dFormat = inferModelFormat(
      model3dUrl,
      typeof body?.model3dFormat === "string" ? body.model3dFormat : undefined
    );

    const now = new Date().toISOString();
    const ref = db.collection("products").doc();

    const product: ProductItem = {
      id: ref.id,
      name,
      slug: toSlug(body?.slug ? String(body.slug) : name) || ref.id,
      category,
      sku: String(body?.sku || "").trim(),
      price: String(body?.price || "Enterprise Quote").trim(),
      availability,
      tagline,
      description: String(body?.description || tagline).trim(),
      images,
      model3dUrl,
      model3dFormat,
      specs,
      featured: Boolean(body?.featured),
      published: body?.published !== false,
      order: Number.isFinite(Number(body?.order)) ? Number(body.order) : 10,
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(product);
    return NextResponse.json({ ok: true, product }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create product.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
