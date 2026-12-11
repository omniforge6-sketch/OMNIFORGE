import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import type {
  ProjectItem,
  ProjectMediaItem,
  ProjectProgressNote,
  ProjectStatus,
} from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("projects").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    const existing = snap.data() as ProjectItem;
    const body = await req.json();

    if (user.role === "member") {
      const assigned = (existing.assignedMemberEmails || []).map(normalizeEmail);
      if (!assigned.includes(user.email)) {
        return NextResponse.json(
          { error: "Members can only post updates on projects assigned to them." },
          { status: 403 }
        );
      }

      const memberUpdates: Partial<ProjectItem> = {
        updatedAt: new Date().toISOString(),
      };

      if (
        body?.status === "planning" ||
        body?.status === "in_progress" ||
        body?.status === "completed"
      ) {
        memberUpdates.status = body.status as ProjectStatus;
      }

      if (typeof body?.newProgressNote === "string" && body.newProgressNote.trim()) {
        const noteEntry: ProjectProgressNote = {
          id: `${Date.now()}`,
          authorEmail: user.email,
          authorName: user.displayName,
          note: body.newProgressNote.trim(),
          mediaUrl:
            typeof body?.noteMediaUrl === "string" && body.noteMediaUrl.trim()
              ? body.noteMediaUrl.trim()
              : undefined,
          mediaType: body?.noteMediaType === "video" ? "video" : "image",
          createdAt: new Date().toISOString(),
        };
        memberUpdates.progressNotes = [noteEntry, ...(existing.progressNotes || [])];
      }

      await ref.update(memberUpdates);
      const updated = await ref.get();
      return NextResponse.json({
        ok: true,
        project: { id: updated.id, ...updated.data() },
      });
    }

    // Admin updates
    const updates: Partial<ProjectItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body?.title === "string") updates.title = body.title.trim();
    if (typeof body?.serviceId === "string") updates.serviceId = body.serviceId.trim();
    if (typeof body?.category === "string") updates.category = body.category.trim();
    if (typeof body?.clientName === "string")
      updates.clientName = body.clientName.trim();
    if (typeof body?.clientLogoUrl === "string")
      updates.clientLogoUrl = body.clientLogoUrl.trim();
    if (typeof body?.summary === "string") updates.summary = body.summary.trim();
    if (typeof body?.description === "string")
      updates.description = body.description.trim();
    if (typeof body?.liveUrl === "string") updates.liveUrl = body.liveUrl.trim();
    if (typeof body?.featured === "boolean") updates.featured = body.featured;
    if (typeof body?.published === "boolean") updates.published = body.published;
    if (
      body?.status === "planning" ||
      body?.status === "in_progress" ||
      body?.status === "completed"
    ) {
      updates.status = body.status as ProjectStatus;
    }
    if (Array.isArray(body?.tags)) {
      updates.tags = body.tags.map((t: unknown) => String(t).trim()).filter(Boolean);
    }
    if (Array.isArray(body?.assignedMemberEmails)) {
      updates.assignedMemberEmails = Array.from(
        new Set(
          body.assignedMemberEmails
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter(Boolean)
        )
      );
    }
    if (Array.isArray(body?.media)) {
      updates.media = body.media
        .filter((m: unknown) => Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url))
        .map((m: ProjectMediaItem) => ({
          url: String(m.url).trim(),
          publicId: m.publicId ? String(m.publicId) : undefined,
          type: m.type === "video" ? "video" : "image",
          caption: m.caption ? String(m.caption) : undefined,
        }));
    }

    await ref.update(updates);
    const updatedSnap = await ref.get();
    return NextResponse.json({
      ok: true,
      project: { id: updatedSnap.id, ...updatedSnap.data() },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update project.";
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

  await db.collection("projects").doc(id).delete();
  return NextResponse.json({ ok: true });
}
