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
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  parseBoundedLimit,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
} from "@/lib/validation";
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
  let requestUserRole: string | null = null;
  let requestUserEmail = "";

  if (includeAll) {
    const user = await verifyAuthFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (user.role !== "admin" && user.role !== "member") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    requestUserRole = user.role;
    requestUserEmail = user.email;
  }

  try {
    const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 40, 100);
    const publishedBase = db
      .collection("services")
      .where("published", "==", true)
      .select(
        "title",
        "slug",
        "category",
        "tagline",
        "description",
        "icon",
        "bentoSpan",
        "deliverables",
        "startingPrice",
        "turnaround",
        "mediaUrl",
        "mediaType",
        "order",
        "published",
        "approvalStatus"
      );

    const snap = includeAll
      ? await db
          .collection("services")
          .orderBy("order", "asc")
          .select(
            "title",
            "slug",
            "category",
            "tagline",
            "description",
            "icon",
            "bentoSpan",
            "deliverables",
            "startingPrice",
            "turnaround",
            "mediaUrl",
            "mediaType",
            "order",
            "published",
            "approvalStatus",
            "submittedByEmail",
            "submittedByName",
            "submittedByRole",
            "reviewNote",
            "reviewedByEmail",
            "reviewedAt",
            "createdBy",
            "createdAt",
            "updatedAt"
          )
          .limit(maxDocs)
          .get()
      : await getQueryWithIndexFallback(
          publishedBase.orderBy("order", "asc").limit(maxDocs),
          publishedBase.limit(Math.max(maxDocs, 150))
        );

    const services = snap.docs
      .map((d) => {
        const raw = d.data() as Partial<ServiceItem>;
        return {
          ...(raw as Omit<ServiceItem, "id">),
          id: d.id,
          deliverables: Array.isArray(raw.deliverables) ? raw.deliverables : [],
        };
      })
      .filter((svc) =>
        includeAll
          ? requestUserRole === "admin" ||
            canMemberAccessCatalogItem(svc, requestUserEmail)
          : isApprovedPublishedItem(svc)
      )
      .sort((a, b) => (a.order ?? 999) - (b.order ?? 999))
      .slice(0, maxDocs);

    return NextResponse.json({ services });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load services.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member"]);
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
    const title = String(body.title || "").trim();
    const category = String(body.category || title).trim() || title;
    const tagline = String(body.tagline || "").trim();
    const description = String(body.description || "").trim();

    if (!title || !tagline) {
      return NextResponse.json(
        { error: "Service title and tagline are required." },
        { status: 400 }
      );
    }

    const rawMediaUrl = String(body.mediaUrl || "").trim();
    const mediaUrl = rawMediaUrl
      ? sanitizeHttpUrl(rawMediaUrl, { allowRelative: true })
      : "";
    if (rawMediaUrl && !mediaUrl) {
      return NextResponse.json(
        { error: "Media URL must be a valid http(s) URL." },
        { status: 400 }
      );
    }

    const bentoSpan: BentoSpan =
      body.bentoSpan === "wide" || body.bentoSpan === "tall"
        ? body.bentoSpan
        : "standard";

    const deliverables = Array.isArray(body.deliverables)
      ? body.deliverables.map((d: unknown) => String(d).trim()).filter(Boolean)
      : [];

    const now = new Date().toISOString();
    const ref = db.collection("services").doc();
    const isMemberSubmission = user.role === "member";
    const published = isMemberSubmission ? false : body.published !== false;

    const service: ServiceItem = {
      id: ref.id,
      title,
      slug: toSlug(body.slug ? String(body.slug) : title) || ref.id,
      category,
      tagline,
      description: description || tagline,
      icon: String(body.icon || "Layers").trim(),
      bentoSpan,
      deliverables,
      startingPrice: String(body.startingPrice || "Custom Quote").trim(),
      turnaround: String(body.turnaround || "2–4 weeks").trim(),
      mediaUrl,
      mediaType: body.mediaType === "video" ? "video" : "image",
      order: parseStrictOrder(body.order, 10),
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
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(service);

    if (isMemberSubmission) {
      const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
        itemType: "service",
        itemId: service.id,
        itemTitle: service.title,
        category: service.category,
        summary: service.tagline,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
      });

      return NextResponse.json(
        {
          ok: true,
          service,
          pendingApproval: true,
          adminAlert,
        },
        { status: 201 }
      );
    }

    invalidateShowcaseCache();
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
