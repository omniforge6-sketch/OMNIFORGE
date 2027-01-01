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
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import { resolveFeatureFlags } from "@/lib/feature-flags";
import { getSiteSettings, invalidateShowcaseCache } from "@/lib/firestore-data";
import { sanitizeServiceDetailGroups } from "@/lib/service-catalog-details";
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
  sanitizeImageUrlList,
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
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ services: [] }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ services: [] }),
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
        "detailGroups",
        "startingPrice",
        "turnaround",
        "mediaUrl",
        "mediaType",
        "images",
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
            "detailGroups",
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
          images: Array.isArray(raw.images) ? raw.images : [],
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

    return attachObservabilityHeaders(
      NextResponse.json({ services }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load services.", {
      route: "/api/services:GET",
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
    bucket: "catalog-create-service",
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
    const title = clampString(body.title, 140);
    const category = clampString(body.category || title, 80) || title;
    const tagline = clampString(body.tagline, 260);
    const description = clampString(body.description, 4000);

    if (!title || !tagline) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Service title and tagline are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const images = sanitizeImageUrlList(body.images, {
      allowRelative: true,
      maxItems: 15,
    });
    const rawMediaUrl = String(body.mediaUrl || "").trim();
    const explicitMediaUrl = rawMediaUrl
      ? sanitizeHttpUrl(rawMediaUrl, { allowRelative: true })
      : "";
    if (rawMediaUrl && !explicitMediaUrl) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Media URL must be a valid http(s) URL." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    const mediaUrl = explicitMediaUrl || images[0] || "";
    const mediaType =
      explicitMediaUrl && body.mediaType === "video" ? "video" : "image";
    const mediaPublicId = resolveStoredPublicId(body.mediaPublicId, mediaUrl);
    const explicitImgPids = Array.isArray(body.imagePublicIds)
      ? body.imagePublicIds
          .slice(0, 15)
          .map((p: unknown) => clampString(p, 240))
          .filter(Boolean)
      : [];
    const imagePublicIds = Array.from(
      new Set([...explicitImgPids, ...buildPublicIdListForUrls(images)])
    ).slice(0, 15);

    const bentoSpan: BentoSpan =
      body.bentoSpan === "wide" || body.bentoSpan === "tall"
        ? body.bentoSpan
        : "standard";

    const deliverables = Array.isArray(body.deliverables)
      ? body.deliverables
          .slice(0, 25)
          .map((d: unknown) => clampString(d, 160))
          .filter(Boolean)
      : [];

    const hasDetailGroups = Array.isArray(body.detailGroups);
    const detailGroups = hasDetailGroups
      ? sanitizeServiceDetailGroups(body.detailGroups)
      : undefined;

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
      icon: clampString(body.icon || "Layers", 40) || "Layers",
      bentoSpan,
      deliverables,
      ...(hasDetailGroups ? { detailGroups } : {}),
      startingPrice: clampString(body.startingPrice || "Custom Quote", 80),
      turnaround: clampString(body.turnaround || "2–4 weeks", 80),
      mediaUrl,
      ...(mediaPublicId ? { mediaPublicId } : {}),
      mediaType,
      images,
      ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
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

      return attachObservabilityHeaders(
        NextResponse.json(
          {
            ok: true,
            service,
            pendingApproval: true,
            adminAlert,
          },
          { status: 201 }
        ),
        startedAt,
        reqId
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

    return attachObservabilityHeaders(
      NextResponse.json(
        { ok: true, service, notificationResult },
        { status: 201 }
      ),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to create service.", {
      route: "/api/services:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
