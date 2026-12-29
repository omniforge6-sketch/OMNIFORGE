import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import {
  canMemberAccessCatalogItem,
  isApprovedPublishedItem,
  notifyAdminsOfMemberSubmission,
} from "@/lib/admin-notifications";
import {
  buildPublicIdListForUrls,
  resolveStoredPublicId,
} from "@/lib/cloudinary-assets";
import { resolveFeatureFlags } from "@/lib/feature-flags";
import { getSiteSettings, invalidateShowcaseCache } from "@/lib/firestore-data";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  parseBoundedLimit,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
} from "@/lib/validation";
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
  if (!url.trim()) return "";
  if (
    explicit === "glb" ||
    explicit === "gltf" ||
    explicit === "obj" ||
    explicit === "image3d"
  ) {
    return explicit;
  }
  const cleanPath = url.split("?")[0]?.split("#")[0]?.toLowerCase() || "";
  if (cleanPath.endsWith(".glb")) return "glb";
  if (cleanPath.endsWith(".gltf")) return "gltf";
  if (cleanPath.endsWith(".obj")) return "obj";
  return "image3d";
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ products: [] }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ products: [] }),
      startedAt,
      reqId
    );
  }

  const includeAll = req.nextUrl.searchParams.get("all") === "true";
  let requestUserRole: string | null = null;
  let requestUserEmail = "";

  if (includeAll) {
    const user = await verifyAuthFromRequest(req);
    if (!user) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Authentication required." }, { status: 401 }),
        startedAt,
        reqId
      );
    }
    if (user.role !== "admin" && user.role !== "member") {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Forbidden." }, { status: 403 }),
        startedAt,
        reqId
      );
    }
    requestUserRole = user.role;
    requestUserEmail = user.email;
  }

  try {
    const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 30, 100);
    const publishedBase = db
      .collection("products")
      .where("published", "==", true)
      .select(
        "name",
        "slug",
        "category",
        "sku",
        "price",
        "availability",
        "tagline",
        "description",
        "images",
        "model3dUrl",
        "model3dFormat",
        "specs",
        "featured",
        "published",
        "approvalStatus",
        "order",
        "createdAt"
      );
    const snap = includeAll
      ? await db
          .collection("products")
          .orderBy("order", "asc")
          .select(
            "name",
            "slug",
            "category",
            "sku",
            "price",
            "availability",
            "tagline",
            "description",
            "images",
            "model3dUrl",
            "model3dFormat",
            "specs",
            "featured",
            "published",
            "approvalStatus",
            "submittedByEmail",
            "submittedByName",
            "submittedByRole",
            "reviewNote",
            "reviewedByEmail",
            "reviewedAt",
            "createdBy",
            "order",
            "createdAt",
            "updatedAt"
          )
          .limit(maxDocs)
          .get()
      : await getQueryWithIndexFallback(
          publishedBase.orderBy("order", "asc").limit(maxDocs),
          publishedBase.limit(Math.max(maxDocs, 150))
        );

    const products = snap.docs
      .map((d) => {
        const raw = d.data() as Partial<ProductItem>;
        return {
          ...(raw as Omit<ProductItem, "id">),
          id: d.id,
          images: Array.isArray(raw.images) ? raw.images : [],
          specs: Array.isArray(raw.specs) ? raw.specs : [],
          model3dUrl: raw.model3dUrl || "",
        };
      })
      .filter((p) =>
        includeAll
          ? requestUserRole === "admin" ||
            canMemberAccessCatalogItem(p, requestUserEmail)
          : isApprovedPublishedItem(p)
      )
      .sort((a, b) => {
        const orderDiff = (a.order ?? 999) - (b.order ?? 999);
        if (orderDiff !== 0) return orderDiff;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      })
      .slice(0, maxDocs);

    return attachObservabilityHeaders(
      NextResponse.json({ products }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load products.", {
      route: "/api/products:GET",
      req,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member"]);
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
    bucket: "catalog-create-product",
    identifier: user.uid,
    limit: 20,
    windowMs: 10 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    if (user.role === "member") {
      const settings = await getSiteSettings();
      const flags = resolveFeatureFlags(settings.featureFlags);
      if (!flags.enableMemberSelfSubmissions) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Member catalog submissions are currently disabled by Admin." },
            { status: 403 }
          ),
          startedAt,
          reqId
        );
      }
    }
    const name = clampString(body.name, 160);
    const category = clampString(body.category || "Enterprise Hardware", 80);
    const tagline = clampString(body.tagline, 260);

    if (!name || !tagline) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Product name and tagline are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const availability: ProductAvailability =
      body.availability === "in_stock" ||
      body.availability === "made_to_order" ||
      body.availability === "enterprise_quote"
        ? body.availability
        : "enterprise_quote";

    const images = Array.isArray(body.images)
      ? body.images
          .slice(0, 15)
          .map((u: unknown) => sanitizeHttpUrl(String(u)))
          .filter(Boolean)
      : [];
    const explicitImgPids = Array.isArray(body.imagePublicIds)
      ? body.imagePublicIds
          .slice(0, 15)
          .map((p: unknown) => clampString(p, 240))
          .filter(Boolean)
      : [];
    const imagePublicIds = Array.from(
      new Set([...explicitImgPids, ...buildPublicIdListForUrls(images)])
    ).slice(0, 15);

    const specs = Array.isArray(body.specs)
      ? body.specs
          .slice(0, 25)
          .map((s: unknown) => clampString(s, 180))
          .filter(Boolean)
      : [];

    const rawModelUrl = String(body.model3dUrl || "").trim();
    const model3dUrl = rawModelUrl ? sanitizeHttpUrl(rawModelUrl) : "";
    if (rawModelUrl && !model3dUrl) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "3D Model URL must be a valid http(s) URL." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const model3dFormat = inferModelFormat(
      model3dUrl,
      typeof body.model3dFormat === "string" ? body.model3dFormat : undefined
    );
    const model3dPublicId = resolveStoredPublicId(body.model3dPublicId, model3dUrl);

    const now = new Date().toISOString();
    const ref = db.collection("products").doc();
    const isMemberSubmission = user.role === "member";
    const published = isMemberSubmission ? false : body.published !== false;

    const product: ProductItem = {
      id: ref.id,
      name,
      slug: toSlug(body.slug ? String(body.slug) : name) || ref.id,
      category,
      sku: clampString(body.sku, 80),
      price: clampString(body.price || "Enterprise Quote", 80),
      availability,
      tagline,
      description: clampString(body.description || tagline, 4000),
      images,
      ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
      model3dUrl,
      ...(model3dPublicId ? { model3dPublicId } : {}),
      model3dFormat,
      specs,
      featured: isMemberSubmission ? false : Boolean(body.featured),
      published,
      approvalStatus: isMemberSubmission
        ? "pending"
        : published
          ? "approved"
          : undefined,
      ...(isMemberSubmission
        ? {
            submittedByEmail: user.email,
            submittedByName: user.displayName,
            submittedByRole: user.role,
          }
        : {}),
      order: parseStrictOrder(body.order, 10),
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(product);

    if (isMemberSubmission) {
      const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
        itemType: "product",
        itemId: product.id,
        itemTitle: product.name,
        category: product.category,
        summary: product.tagline,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
      });

      return attachObservabilityHeaders(
        NextResponse.json(
          { ok: true, product, pendingApproval: true, adminAlert },
          { status: 201 }
        ),
        startedAt,
        reqId
      );
    }

    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, product }, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to create product.", {
      route: "/api/products:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
