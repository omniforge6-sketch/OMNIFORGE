import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  isValidEmailAddress,
  isValidFirestoreId,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type {
  ProjectItem,
  ProjectMediaItem,
  ProjectProgressNote,
  ProjectStatus,
} from "@/types/domain";

function buildProgressNoteEntry(
  body: Record<string, unknown>,
  user: { email: string; displayName: string }
): { entry?: ProjectProgressNote; error?: string } {
  if (typeof body.newProgressNote !== "string" || !body.newProgressNote.trim()) {
    return {};
  }
  const entry: ProjectProgressNote = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    authorEmail: user.email,
    authorName: user.displayName,
    note: body.newProgressNote.trim().slice(0, 3000),
    createdAt: new Date().toISOString(),
  };
  if (typeof body.noteMediaUrl === "string" && body.noteMediaUrl.trim()) {
    const safeUrl = sanitizeHttpUrl(body.noteMediaUrl);
    if (!safeUrl) {
      return { error: "Milestone attachment URL must be a valid http(s) URL." };
    }
    entry.mediaUrl = safeUrl;
    entry.mediaType = body.noteMediaType === "video" ? "video" : "image";
  }
  return { entry };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("projects").doc(id);

    if (user.role === "member") {
      const noteCheck = buildProgressNoteEntry(body, user);
      if (noteCheck.error) {
        return NextResponse.json({ error: noteCheck.error }, { status: 400 });
      }

      const validStatus =
        body.status === "planning" ||
        body.status === "in_progress" ||
        body.status === "completed";

      const wantsCatalogEdit =
        typeof body.title === "string" ||
        typeof body.category === "string" ||
        typeof body.summary === "string" ||
        typeof body.description === "string" ||
        typeof body.clientName === "string" ||
        typeof body.clientLogoUrl === "string" ||
        typeof body.liveUrl === "string" ||
        Array.isArray(body.tags) ||
        Array.isArray(body.media);

      if (!validStatus && !noteCheck.entry && !wantsCatalogEdit) {
        return NextResponse.json(
          { error: "Members may update assigned project progress or edit their own pending submissions." },
          { status: 400 }
        );
      }

      const txResult = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) return { status: 404 as const };

        const existing = snap.data() as ProjectItem;
        const assigned = (existing.assignedMemberEmails || []).map(normalizeEmail);
        const isOwner =
          normalizeEmail(existing.createdBy || "") === user.email ||
          normalizeEmail(existing.submittedByEmail || "") === user.email;

        if (wantsCatalogEdit) {
          if (!isOwner || existing.published || existing.approvalStatus === "approved") {
            return {
              status: 403 as const,
              error:
                "Approved live projects or team-wide projects can only have details edited by an Admin.",
            };
          }
        } else if (!assigned.includes(user.email) && !isOwner) {
          return {
            status: 403 as const,
            error: "Members can only post updates on projects assigned to them.",
          };
        }

        const memberUpdates: Partial<ProjectItem> = {
          updatedAt: new Date().toISOString(),
        };
        if (validStatus) {
          memberUpdates.status = body.status as ProjectStatus;
        }
        if (noteCheck.entry) {
          memberUpdates.progressNotes = [
            noteCheck.entry,
            ...(existing.progressNotes || []),
          ];
        }
        if (wantsCatalogEdit) {
          if (typeof body.title === "string" && body.title.trim()) {
            memberUpdates.title = body.title.trim();
          }
          if (typeof body.serviceId === "string") {
            memberUpdates.serviceId = body.serviceId.trim();
          }
          if (typeof body.category === "string" && body.category.trim()) {
            memberUpdates.category = body.category.trim();
          }
          if (typeof body.clientName === "string") {
            memberUpdates.clientName = body.clientName.trim();
          }
          if (typeof body.clientLogoUrl === "string") {
            memberUpdates.clientLogoUrl = sanitizeHttpUrl(body.clientLogoUrl, {
              allowRelative: true,
            });
          }
          if (typeof body.summary === "string" && body.summary.trim()) {
            memberUpdates.summary = body.summary.trim();
          }
          if (typeof body.description === "string") {
            memberUpdates.description = body.description.trim();
          }
          if (typeof body.liveUrl === "string") {
            memberUpdates.liveUrl = sanitizeHttpUrl(body.liveUrl);
          }
          if (Array.isArray(body.tags)) {
            memberUpdates.tags = body.tags
              .map((t: unknown) => String(t).trim())
              .filter(Boolean);
          }
          if (Array.isArray(body.media)) {
            memberUpdates.media = body.media
              .filter((m: unknown) =>
                Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url)
              )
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
              .filter((m): m is ProjectMediaItem => Boolean(m));
          }
          memberUpdates.published = false;
          memberUpdates.featured = false;
          memberUpdates.approvalStatus = "pending";
          memberUpdates.reviewNote = "";
        }

        tx.update(ref, memberUpdates);
        return {
          status: 200 as const,
          resubmitted: wantsCatalogEdit,
          project: { ...existing, ...memberUpdates, id: snap.id },
        };
      });

      if (txResult.status === 404) {
        return NextResponse.json({ error: "Project not found." }, { status: 404 });
      }
      if (txResult.status === 403) {
        return NextResponse.json(
          { error: txResult.error },
          { status: 403 }
        );
      }

      if (txResult.resubmitted) {
        const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
          itemType: "project",
          itemId: txResult.project.id,
          itemTitle: txResult.project.title,
          category: txResult.project.category,
          summary: txResult.project.summary,
          submittedByEmail: user.email,
          submittedByName: user.displayName,
        });
        return NextResponse.json({
          ok: true,
          project: txResult.project,
          pendingApproval: true,
          adminAlert,
        });
      }

      invalidateShowcaseCache();
      return NextResponse.json({ ok: true, project: txResult.project });
    }

    // Admin updates (including posting milestone progress notes from Member Workspace preview)
    const noteCheck = buildProgressNoteEntry(body, user);
    if (noteCheck.error) {
      return NextResponse.json({ error: noteCheck.error }, { status: 400 });
    }

    const updates: Partial<ProjectItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.title === "string") {
      const cleanTitle = body.title.trim();
      if (!cleanTitle) {
        return NextResponse.json(
          { error: "Project title cannot be empty." },
          { status: 400 }
        );
      }
      updates.title = cleanTitle;
    }
    if (typeof body.serviceId === "string") updates.serviceId = body.serviceId.trim();
    if (typeof body.category === "string") {
      const cleanCat = body.category.trim();
      if (!cleanCat) {
        return NextResponse.json(
          { error: "Project category cannot be empty." },
          { status: 400 }
        );
      }
      updates.category = cleanCat;
    }
    if (typeof body.clientName === "string")
      updates.clientName = body.clientName.trim();
    if (typeof body.clientLogoUrl === "string")
      updates.clientLogoUrl = sanitizeHttpUrl(body.clientLogoUrl, {
        allowRelative: true,
      });
    if (typeof body.summary === "string") {
      const cleanSummary = body.summary.trim();
      if (!cleanSummary) {
        return NextResponse.json(
          { error: "Project summary cannot be empty." },
          { status: 400 }
        );
      }
      updates.summary = cleanSummary;
    }
    if (typeof body.description === "string")
      updates.description = body.description.trim();
    if (typeof body.liveUrl === "string")
      updates.liveUrl = sanitizeHttpUrl(body.liveUrl);
    if (typeof body.featured === "boolean") updates.featured = body.featured;
    if (typeof body.published === "boolean") updates.published = body.published;
    if (
      body.status === "planning" ||
      body.status === "in_progress" ||
      body.status === "completed"
    ) {
      updates.status = body.status as ProjectStatus;
    }
    if (Array.isArray(body.tags)) {
      updates.tags = body.tags.map((t: unknown) => String(t).trim()).filter(Boolean);
    }
    if (Array.isArray(body.assignedMemberEmails)) {
      updates.assignedMemberEmails = Array.from(
        new Set(
          body.assignedMemberEmails
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter((e: string) => isValidEmailAddress(e))
        )
      );
    }
    if (Array.isArray(body.media)) {
      updates.media = body.media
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
        .filter((m): m is ProjectMediaItem => Boolean(m));
    }

    const adminTx = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const existing = snap.data() as ProjectItem;
      const approvalPatch = computeAdminApprovalPatch({
        approvalAction: body.approvalAction,
        requestedPublished: body.published,
        existingPublished: existing.published,
        existingApprovalStatus: existing.approvalStatus,
        reviewNote: body.reviewNote,
        adminEmail: user.email,
      });
      const { shouldResolveNotification, ...fields } = approvalPatch;
      const mergedUpdates = { ...updates, ...fields };
      if (noteCheck.entry) {
        mergedUpdates.progressNotes = [
          noteCheck.entry,
          ...(existing.progressNotes || []),
        ];
      }
      tx.update(ref, mergedUpdates);
      return {
        project: { ...existing, ...mergedUpdates, id: snap.id },
        resolveStatus: shouldResolveNotification,
      };
    });

    if (!adminTx) {
      return NextResponse.json({ error: "Project not found." }, { status: 404 });
    }

    if (adminTx.resolveStatus) {
      await resolveAdminNotificationsForItem(
        db,
        "project",
        adminTx.project.id,
        adminTx.resolveStatus,
        user.email
      );
    }

    invalidateShowcaseCache();
    return NextResponse.json({ ok: true, project: adminTx.project });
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
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid project ID." }, { status: 400 });
  }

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
    await ref.delete();
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete project.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
