import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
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
    const mediaPid = resolveStoredPublicId(body.noteMediaPublicId, safeUrl);
    if (mediaPid) entry.mediaPublicId = mediaPid;
    entry.mediaType = body.noteMediaType === "video" ? "video" : "image";
  }
  return { entry };
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid project ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("projects").doc(id);

    if (user.role === "member") {
      const noteCheck = buildProgressNoteEntry(body, user);
      if (noteCheck.error) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: noteCheck.error }, { status: 400 }),
          startedAt,
          reqId
        );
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
        return attachObservabilityHeaders(
          NextResponse.json(
            {
              error:
                "Members may update assigned project progress or edit their own pending submissions.",
            },
            { status: 400 }
          ),
          startedAt,
          reqId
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
        const isPendingOwnSubmission =
          isOwner && !existing.published && existing.approvalStatus !== "approved";

        if (wantsCatalogEdit) {
          if (!isPendingOwnSubmission) {
            return {
              status: 403 as const,
              error:
                "Approved live projects or team-wide projects can only have details edited by an Admin.",
            };
          }
        } else if (!assigned.includes(user.email) && !isPendingOwnSubmission) {
          return {
            status: 403 as const,
            error: "Members can only post updates on projects currently assigned to them.",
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
            memberUpdates.title = clampString(body.title, 160);
          }
          if (typeof body.serviceId === "string") {
            memberUpdates.serviceId = clampString(body.serviceId, 80);
          }
          if (typeof body.category === "string" && body.category.trim()) {
            memberUpdates.category = clampString(body.category, 80);
          }
          if (typeof body.clientName === "string") {
            memberUpdates.clientName = clampString(body.clientName, 120);
          }
          if (typeof body.clientLogoUrl === "string") {
            memberUpdates.clientLogoUrl = sanitizeHttpUrl(body.clientLogoUrl, {
              allowRelative: true,
            });
          }
          if (typeof body.summary === "string" && body.summary.trim()) {
            memberUpdates.summary = clampString(body.summary, 600);
          }
          if (typeof body.description === "string") {
            memberUpdates.description = clampString(body.description, 5000);
          }
          if (typeof body.liveUrl === "string") {
            memberUpdates.liveUrl = sanitizeHttpUrl(body.liveUrl);
          }
          if (Array.isArray(body.tags)) {
            memberUpdates.tags = body.tags
              .slice(0, 20)
              .map((t: unknown) => clampString(t, 40))
              .filter(Boolean);
          }
          if (Array.isArray(body.media)) {
            memberUpdates.media = body.media
              .filter((m: unknown) =>
                Boolean(m && typeof m === "object" && (m as ProjectMediaItem).url)
              )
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
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Project not found." }, { status: 404 }),
          startedAt,
          reqId
        );
      }
      if (txResult.status === 403) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: txResult.error }, { status: 403 }),
          startedAt,
          reqId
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
        return attachObservabilityHeaders(
          NextResponse.json({
            ok: true,
            project: txResult.project,
            pendingApproval: true,
            adminAlert,
          }),
          startedAt,
          reqId
        );
      }

      invalidateShowcaseCache();
      return attachObservabilityHeaders(
        NextResponse.json({ ok: true, project: txResult.project }),
        startedAt,
        reqId
      );
    }

    // Admin updates (including posting milestone progress notes from Member Workspace preview)
    const noteCheck = buildProgressNoteEntry(body, user);
    if (noteCheck.error) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: noteCheck.error }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    const updates: Partial<ProjectItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.title === "string") {
      const cleanTitle = clampString(body.title, 160);
      if (!cleanTitle) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Project title cannot be empty." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      updates.title = cleanTitle;
    }
    if (typeof body.serviceId === "string")
      updates.serviceId = clampString(body.serviceId, 80);
    if (typeof body.category === "string") {
      const cleanCat = clampString(body.category, 80);
      if (!cleanCat) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Project category cannot be empty." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      updates.category = cleanCat;
    }
    if (typeof body.clientName === "string")
      updates.clientName = clampString(body.clientName, 120);
    if (typeof body.clientLogoUrl === "string")
      updates.clientLogoUrl = sanitizeHttpUrl(body.clientLogoUrl, {
        allowRelative: true,
      });
    if (typeof body.summary === "string") {
      const cleanSummary = clampString(body.summary, 600);
      if (!cleanSummary) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Project summary cannot be empty." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      updates.summary = cleanSummary;
    }
    if (typeof body.description === "string")
      updates.description = clampString(body.description, 5000);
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
      updates.tags = body.tags
        .slice(0, 20)
        .map((t: unknown) => clampString(t, 40))
        .filter(Boolean);
    }
    if (Array.isArray(body.assignedMemberEmails)) {
      updates.assignedMemberEmails = Array.from(
        new Set(
          body.assignedMemberEmails
            .slice(0, 30)
            .map((e: unknown) => normalizeEmail(String(e)))
            .filter((e: string) => isValidEmailAddress(e))
        )
      );
    }
    if (Array.isArray(body.media)) {
      updates.media = body.media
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
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Project not found." }, { status: 404 }),
        startedAt,
        reqId
      );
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
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true, project: adminTx.project }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update project.", {
      route: "/api/projects/[id]:PATCH",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid project ID." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const ref = db.collection("projects").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Project not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    await ref.delete();
    invalidateShowcaseCache();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete project.", {
      route: "/api/projects/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
