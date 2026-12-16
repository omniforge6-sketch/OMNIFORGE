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
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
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
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ projects: [] });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ projects: [] });

  const includeAll = req.nextUrl.searchParams.get("all") === "true";
  let userRole: string | null = null;
  let userEmail = "";

  if (includeAll) {
    const user = await verifyAuthFromRequest(req);
    if (!user) {
      return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    }
    if (user.role !== "admin" && user.role !== "member") {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    userRole = user.role;
    userEmail = user.email;
  }

  try {
    const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 30, 100);
    const summaryOnly = req.nextUrl.searchParams.get("fields") === "summary";

    if (includeAll && userRole === "member") {
      // Query assigned projects, member-submitted projects, and published showcase without leaking other members' drafts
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
      const map = new Map<string, ProjectItem>();
      for (const d of [
        ...assignedSnap.docs,
        ...submittedSnap.docs,
        ...createdSnap.docs,
        ...publishedSnap.docs,
      ]) {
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
      const projects = Array.from(map.values())
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
      return NextResponse.json({ projects });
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

    return NextResponse.json({ projects });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load projects.";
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
    const category = String(body.category || "").trim();
    const summary = String(body.summary || "").trim();

    if (!title || !category || !summary) {
      return NextResponse.json(
        { error: "Project title, category, and summary are required." },
        { status: 400 }
      );
    }

    if (
      body.status !== undefined &&
      body.status !== "planning" &&
      body.status !== "in_progress" &&
      body.status !== "completed"
    ) {
      return NextResponse.json(
        { error: "Invalid project status specified." },
        { status: 400 }
      );
    }

    const media: ProjectMediaItem[] = Array.isArray(body.media)
      ? body.media
          .filter((m: unknown) => Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url))
          .map((m: ProjectMediaItem) => {
            const safeUrl = sanitizeHttpUrl(String(m.url));
            if (!safeUrl) return null;
            const item: ProjectMediaItem = {
              url: safeUrl,
              type: m.type === "video" ? "video" : "image",
            };
            if (m.publicId && String(m.publicId).trim()) {
              item.publicId = String(m.publicId).trim();
            }
            if (m.caption && String(m.caption).trim()) {
              item.caption = String(m.caption).trim();
            }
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
    const liveUrl = sanitizeHttpUrl(typeof body.liveUrl === "string" ? body.liveUrl : "");

    const now = new Date().toISOString();
    const ref = db.collection("projects").doc();
    const isMemberSubmission = user.role === "member";
    const published = isMemberSubmission ? false : body.published !== false;
    const rawAssigned = Array.isArray(body.assignedMemberEmails)
      ? Array.from(
          new Set(
            body.assignedMemberEmails
              .map((e: unknown) => normalizeEmail(String(e)))
              .filter((e: string) => isValidEmailAddress(e))
          )
        )
      : [];

    const project: ProjectItem = {
      id: ref.id,
      title,
      slug: toSlug(title) || ref.id,
      serviceId: String(body.serviceId || "").trim(),
      category,
      clientName: String(body.clientName || "").trim(),
      clientLogoUrl,
      summary,
      description: String(body.description || summary).trim(),
      media,
      tags: Array.isArray(body.tags)
        ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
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

      return NextResponse.json(
        { ok: true, project, pendingApproval: true, adminAlert },
        { status: 201 }
      );
    }

    invalidateShowcaseCache();
    return NextResponse.json({ ok: true, project }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create project.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
