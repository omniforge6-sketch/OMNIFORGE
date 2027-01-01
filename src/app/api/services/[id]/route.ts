import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import {
  buildPublicIdListForUrls,
  resolveStoredPublicId,
} from "@/lib/cloudinary-assets";
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import { sanitizeServiceDetailGroups } from "@/lib/service-catalog-details";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
  sanitizeImageUrlList,
} from "@/lib/validation";
import type { ServiceItem } from "@/types/domain";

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
      NextResponse.json({ error: "Invalid service ID." }, { status: 400 }),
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
    const ref = db.collection("services").doc(id);
    const isMember = user.role === "member";

    if (typeof body.title === "string" && !body.title.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Service title cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    if (typeof body.tagline === "string" && !body.tagline.trim()) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Service tagline cannot be empty." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    let safeMediaUrl: string | undefined;
    if (typeof body.mediaUrl === "string") {
      const rawUrl = body.mediaUrl.trim();
      safeMediaUrl = rawUrl
        ? sanitizeHttpUrl(rawUrl, { allowRelative: true })
        : "";
      if (rawUrl && !safeMediaUrl) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Media URL must be a valid http(s) URL." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
    }

    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { kind: "error" as const, status: 404, error: "Service not found." };
      }

      const existing = snap.data() as ServiceItem;
      if (isMember) {
        const ownerMatch =
          (existing.createdBy || "").toLowerCase() === user.email ||
          (existing.submittedByEmail || "").toLowerCase() === user.email;
        if (!ownerMatch) {
          return {
            kind: "error" as const,
            status: 403,
            error: "Members may only edit their own pending service submissions.",
          };
        }
        if (existing.published || existing.approvalStatus === "approved") {
          return {
            kind: "error" as const,
            status: 403,
            error: "Approved live services can only be edited by an Admin.",
          };
        }
      }

      const updates: Partial<ServiceItem> = {
        updatedAt: new Date().toISOString(),
      };

      if (typeof body.title === "string") updates.title = clampString(body.title, 140);
      if (typeof body.category === "string")
        updates.category = clampString(body.category, 80);
      if (typeof body.tagline === "string")
        updates.tagline = clampString(body.tagline, 260);
      if (typeof body.description === "string")
        updates.description = clampString(body.description, 4000);
      if (typeof body.icon === "string") updates.icon = clampString(body.icon, 40);
      if (
        body.bentoSpan === "wide" ||
        body.bentoSpan === "tall" ||
        body.bentoSpan === "standard"
      ) {
        updates.bentoSpan = body.bentoSpan;
      }
      if (Array.isArray(body.deliverables)) {
        updates.deliverables = body.deliverables
          .slice(0, 25)
          .map((d: unknown) => clampString(d, 160))
          .filter(Boolean);
      }
      if (Array.isArray(body.detailGroups)) {
        updates.detailGroups = sanitizeServiceDetailGroups(body.detailGroups);
      }
      if (typeof body.startingPrice === "string")
        updates.startingPrice = clampString(body.startingPrice, 80);
      if (typeof body.turnaround === "string")
        updates.turnaround = clampString(body.turnaround, 80);
      if (Array.isArray(body.images)) {
        const cleanImages = sanitizeImageUrlList(body.images, {
          allowRelative: true,
          maxItems: 15,
        });
        updates.images = cleanImages;
        const explicitImgPids = Array.isArray(body.imagePublicIds)
          ? body.imagePublicIds
              .slice(0, 15)
              .map((p: unknown) => clampString(p, 240))
              .filter(Boolean)
          : [];
        updates.imagePublicIds = Array.from(
          new Set([...explicitImgPids, ...buildPublicIdListForUrls(cleanImages)])
        ).slice(0, 15);
      }
      if (safeMediaUrl !== undefined) {
        const resolvedMediaUrl =
          safeMediaUrl ||
          (body.mediaType !== "video" && Array.isArray(updates.images)
            ? updates.images[0] || ""
            : "");
        updates.mediaUrl = resolvedMediaUrl;
        updates.mediaPublicId =
          resolveStoredPublicId(body.mediaPublicId, resolvedMediaUrl) || "";
      } else if (
        !existing.mediaUrl &&
        Array.isArray(updates.images) &&
        updates.images.length > 0
      ) {
        updates.mediaUrl = updates.images[0];
        updates.mediaType = "image";
        updates.mediaPublicId = resolveStoredPublicId(undefined, updates.images[0]) || "";
      }
      if (body.mediaType === "image" || body.mediaType === "video") {
        updates.mediaType = body.mediaType;
      }
      if (body.order !== undefined) {
        updates.order = parseStrictOrder(body.order, Number(existing.order ?? 10));
      }

      let resolveStatus: "resolved" | "rejected" | undefined;
      if (isMember) {
        updates.published = false;
        updates.approvalStatus = "pending";
        updates.reviewNote = "";
        updates.submittedByEmail = user.email;
        updates.submittedByName = user.displayName;
        updates.submittedByRole = "member";
      } else {
        const approvalPatch = computeAdminApprovalPatch({
          approvalAction: body.approvalAction,
          requestedPublished: body.published,
          existingPublished: existing.published,
          existingApprovalStatus: existing.approvalStatus,
          reviewNote: body.reviewNote,
          adminEmail: user.email,
        });
        resolveStatus = approvalPatch.shouldResolveNotification;
        const { shouldResolveNotification: _omit, ...fields } = approvalPatch;
        void _omit;
        Object.assign(updates, fields);
      }

      tx.update(ref, updates);
      return {
        kind: "ok" as const,
        resolveStatus,
        service: { ...existing, ...updates, id: snap.id } as ServiceItem,
      };
    });

    if (txResult.kind === "error") {
      return attachObservabilityHeaders(
        NextResponse.json({ error: txResult.error }, { status: txResult.status }),
        startedAt,
        reqId
      );
    }

    const updatedService = txResult.service;

    if (isMember) {
      const adminAlert = await notifyAdminsOfMemberSubmission(db, req, {
        itemType: "service",
        itemId: updatedService.id,
        itemTitle: updatedService.title,
        category: updatedService.category,
        summary: updatedService.tagline,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
      });
      return attachObservabilityHeaders(
        NextResponse.json({
          ok: true,
          service: updatedService,
          pendingApproval: true,
          adminAlert,
        }),
        startedAt,
        reqId
      );
    }

    if (txResult.resolveStatus) {
      await resolveAdminNotificationsForItem(
        db,
        "service",
        updatedService.id,
        txResult.resolveStatus,
        user.email
      );
    }

    invalidateShowcaseCache();
    const notificationResult = updatedService.published
      ? await triggerOptionalServiceLaunchNotification(
          db,
          req,
          body,
          updatedService,
          user.email
        )
      : { attempted: false, sentCount: 0, failedCount: 0, recipients: [] };

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        service: updatedService,
        notificationResult,
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update service.", {
      route: "/api/services/[id]:PATCH",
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
      NextResponse.json({ error: "Invalid service ID." }, { status: 400 }),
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
    const ref = db.collection("services").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Service not found." }, { status: 404 }),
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
    return safeApiError(err, "Failed to delete service.", {
      route: "/api/services/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
