import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  normalizeEmail,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import {
  isApprovedPublishedItem,
  notifyAdminsOfMemberSubmission,
} from "@/lib/admin-notifications";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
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
  isValidEmailAddress,
  parseBoundedLimit,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { ProjectItem, ProjectMediaItem, ProjectStatus } from "@/types/domain";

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
      NextResponse.json({ projects: [] }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ projects: [] }),
      startedAt,
      reqId
    );
  }

  const includeAll = req.nextUrl.searchParams.get("all") === "true";
  let userRole: string | null = null;
  let userEmail = "";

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
    userRole = user.role;
    userEmail = user.email;
  }

  try {
    const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 30, 100);
    const summaryOnly = req.nextUrl.searchParams.get("fields") === "summary";

    if (includeAll && userRole === "member") {
      // Query assigned projects, member-submitted projects, and approved published showcase without leaking internal metadata of unrelated projects
      const publishedBase = db.collection("projects").where("published", "==", true);
      const [assignedSnap, submittedSnap, createdSnap, publishedSnap] =
        await Promise.all([
          db
            .collection("projects")
            .where("assignedMemberEmails", "array-contains", userEmail)
            .limit(Math.max(maxDocs, 150))
            .get(),
          db
            .collection("projects")
            .where("submittedByEmail", "==", userEmail)
            .limit(Math.max(maxDocs, 100))
            .get(),
          db
            .collection("projects")
            .where("createdBy", "==", userEmail)
            .limit(Math.max(maxDocs, 100))
            .get(),
          getQueryWithIndexFallback(
            publishedBase.orderBy("createdAt", "desc").limit(maxDocs),
            publishedBase.limit(Math.max(maxDocs, 150))
          ),
        ]);
      const privateIds = new Set<string>();
      const map = new Map<string, ProjectItem>();
      for (const d of [
        ...assignedSnap.docs,
        ...submittedSnap.docs,
        ...createdSnap.docs,
      ]) {
        privateIds.add(d.id);
        const raw = d.data() as Partial<ProjectItem>;
        map.set(d.id, {
          ...(raw as Omit<ProjectItem, "id">),
          id: d.id,
          status: raw.status || "completed",
          media: Array.isArray(raw.media) ? raw.media : [],
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          assignedMemberEmails: Array.isArray(raw.assignedMemberEmails)
            ? raw.assignedMemberEmails
            : [],
          progressNotes: Array.isArray(raw.progressNotes)
            ? raw.progressNotes
            : [],
        });
      }
      for (const d of publishedSnap.docs) {
        if (privateIds.has(d.id)) continue;
        const raw = d.data() as Partial<ProjectItem>;
        if (!isApprovedPublishedItem(raw)) continue;
        map.set(d.id, {
          ...(raw as Omit<ProjectItem, "id">),
          id: d.id,
          status: raw.status || "completed",
          media: Array.isArray(raw.media) ? raw.media : [],
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          assignedMemberEmails: [],
          progressNotes: [],
          submittedByEmail: undefined,
          createdBy: "",
        });
      }
      const projects = Array.from(map.values())
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
      return attachObservabilityHeaders(
        NextResponse.json({ projects }),
        startedAt,
        reqId
      );
    }

    const applySelect = (query: FirebaseFirestore.Query) =>
      !includeAll || summaryOnly
        ? query.select(
            "title",
            "slug",
            "serviceId",
            "category",
            "clientName",
            "clientLogoUrl",
            "summary",
            "description",
            "media",
            "tags",
            "liveUrl",
            "featured",
            "published",
            "approvalStatus",
            "status",
            "createdAt",
            ...(includeAll
              ? [
                  "assignedMemberEmails",
                  "progressNotes",
                  "submittedByEmail",
                  "submittedByName",
                  "submittedByRole",
                  "reviewNote",
                  "createdBy",
                ]
              : [])
          )
        : query;

    const snap = includeAll
      ? await applySelect(
          db.collection("projects").orderBy("createdAt", "desc").limit(maxDocs)
        ).get()
      : await getQueryWithIndexFallback(
          applySelect(
            db
              .collection("projects")
              .where("published", "==", true)
              .orderBy("createdAt", "desc")
              .limit(maxDocs)
          ),
          applySelect(
            db
              .collection("projects")
              .where("published", "==", true)
              .limit(Math.max(maxDocs, 150))
          )
        );

    const projects = snap.docs
      .map((d) => {
        const raw = d.data() as Partial<ProjectItem>;
        return {
          ...(raw as Omit<ProjectItem, "id">),
          id: d.id,
          status: raw.status || "completed",
          media: Array.isArray(raw.media) ? raw.media : [],
          tags: Array.isArray(raw.tags) ? raw.tags : [],
          assignedMemberEmails:
            includeAll && Array.isArray(raw.assignedMemberEmails)
              ? raw.assignedMemberEmails
              : [],
          progressNotes:
            includeAll && Array.isArray(raw.progressNotes)
              ? raw.progressNotes
              : [],
        };
      })
      .filter((p) => (includeAll ? true : isApprovedPublishedItem(p)))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs);

    return attachObservabilityHeaders(
      NextResponse.json({ projects }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load projects.", {
      route: "/api/projects:GET",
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
    bucket: "catalog-create-project",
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
    const title = clampString(body.title, 160);
    const category = clampString(body.category, 80);
    const summary = clampString(body.summary, 600);

    if (!title || !category || !summary) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Project title, category, and summary are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    if (
      body.status !== undefined &&
      body.status !== "planning" &&
      body.status !== "in_progress" &&
      body.status !== "completed"
    ) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Invalid project status specified." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const media: ProjectMediaItem[] = Array.isArray(body.media)
      ? body.media
          .filter((m: unknown) => Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url))
          .slice(0, 20)
          .map((m: ProjectMediaItem) => {
            const safeUrl = sanitizeHttpUrl(String(m.url));
            if (!safeUrl) return null;
            const item: ProjectMediaItem = {
              url: safeUrl,
              type: m.type === "video" ? "video" : "image",
            };
            const pubId = resolveStoredPublicId(m.publicId, safeUrl);
            if (pubId) item.publicId = pubId;
            const cap = clampString(m.caption, 200);
            if (cap) item.caption = cap;
            return item;
          })
          .filter((m): m is ProjectMediaItem => Boolean(m))
      : [];

    const status: ProjectStatus =
      body.status === "planning" || body.status === "in_progress"
        ? body.status
        : "completed";

    const clientLogoUrl = sanitizeHttpUrl(
      typeof body.clientLogoUrl === "string" ? body.clientLogoUrl : "",
      { allowRelative: true }
    );
    const clientLogoPublicId = resolveStoredPublicId(
      body.clientLogoPublicId,
      clientLogoUrl
    );
    const liveUrl = sanitizeHttpUrl(typeof body.liveUrl === "string" ? body.liveUrl : "");

    const now = new Date().toISOString();
    const ref = db.collection("projects").doc();
    const isMemberSubmission = user.role === "member";
    const published = isMemberSubmission ? false : body.published !== false;
    const rawAssigned = Array.isArray(body.assignedMemberEmails)
      ? Array.from(
          new Set(
            body.assignedMemberEmails
              .slice(0, 30)
              .map((e: unknown) => normalizeEmail(String(e)))
              .filter((e: string) => isValidEmailAddress(e))
          )
        )
      : [];

    const project: ProjectItem = {
      id: ref.id,
      title,
      slug: toSlug(title) || ref.id,
      serviceId: clampString(body.serviceId, 80),
      category,
      clientName: clampString(body.clientName, 120),
      clientLogoUrl,
      ...(clientLogoPublicId ? { clientLogoPublicId } : {}),
      summary,
      description: clampString(body.description || summary, 5000),
      media,
      tags: Array.isArray(body.tags)
        ? body.tags
            .slice(0, 20)
            .map((t: unknown) => clampString(t, 40))
            .filter(Boolean)
        : [],
      liveUrl,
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
      assignedMemberEmails: isMemberSubmission
        ? Array.from(new Set([...rawAssigned, user.email]))
        : rawAssigned,
      status,
      progressNotes: [],
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(project);

    if (isMemberSubmission) {
      const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
        itemType: "project",
        itemId: project.id,
        itemTitle: project.title,
        category: project.category,
        summary: project.summary,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
      });

      return attachObservabilityHeaders(
        NextResponse.json(
          { ok: true, project, pendingApproval: true, adminAlert },
          { status: 201 }
        ),
        startedAt,
        reqId
      );
    }

    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, project }, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to create project.", {
      route: "/api/projects:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
