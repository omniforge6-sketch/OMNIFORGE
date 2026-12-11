import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  normalizeEmail,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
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
    if (!user || (user.role !== "admin" && user.role !== "member")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    userRole = user.role;
    userEmail = user.email;
  }

  try {
    const snap = includeAll
      ? await db.collection("projects").get()
      : await db.collection("projects").where("published", "==", true).get();

    let projects = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectItem, "id">) }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    if (includeAll && userRole === "member") {
      projects = projects.filter(
        (p) =>
          p.published ||
          (p.assignedMemberEmails || []).map(normalizeEmail).includes(userEmail)
      );
    }

    return NextResponse.json({ projects });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load projects.";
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
    const category = String(body?.category || "").trim();
    const summary = String(body?.summary || "").trim();

    if (!title || !category || !summary) {
      return NextResponse.json(
        { error: "Project title, category, and summary are required." },
        { status: 400 }
      );
    }

    const media: ProjectMediaItem[] = Array.isArray(body?.media)
      ? body.media
          .filter((m: unknown) => Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url))
          .map((m: ProjectMediaItem) => ({
            url: String(m.url).trim(),
            publicId: m.publicId ? String(m.publicId) : undefined,
            type: m.type === "video" ? "video" : "image",
            caption: m.caption ? String(m.caption) : undefined,
          }))
      : [];

    const status: ProjectStatus =
      body?.status === "planning" || body?.status === "in_progress"
        ? body.status
        : "completed";

    const now = new Date().toISOString();
    const ref = db.collection("projects").doc();

    const project: ProjectItem = {
      id: ref.id,
      title,
      slug: toSlug(title) || ref.id,
      serviceId: String(body?.serviceId || "").trim(),
      category,
      clientName: String(body?.clientName || "").trim(),
      clientLogoUrl: String(body?.clientLogoUrl || "").trim(),
      summary,
      description: String(body?.description || summary).trim(),
      media,
      tags: Array.isArray(body?.tags)
        ? body.tags.map((t: unknown) => String(t).trim()).filter(Boolean)
        : [],
      liveUrl: String(body?.liveUrl || "").trim(),
      featured: Boolean(body?.featured),
      published: body?.published !== false,
      assignedMemberEmails: Array.isArray(body?.assignedMemberEmails)
        ? Array.from(
            new Set(
              body.assignedMemberEmails
                .map((e: unknown) => normalizeEmail(String(e)))
                .filter(Boolean)
            )
          )
        : [],
      status,
      progressNotes: [],
      createdAt: now,
      updatedAt: now,
      createdBy: user.email,
    };

    await ref.set(project);
    return NextResponse.json({ ok: true, project }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create project.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
