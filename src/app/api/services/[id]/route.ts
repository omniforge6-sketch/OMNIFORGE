import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  computeAdminApprovalPatch,
  notifyAdminsOfMemberSubmission,
  resolveAdminNotificationsForItem,
} from "@/lib/admin-notifications";
import { triggerOptionalServiceLaunchNotification } from "@/lib/broadcast-service";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  isValidFirestoreId,
  parseJsonObject,
  parseStrictOrder,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { ServiceItem } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("services").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }

    const existing = snap.data() as ServiceItem;
    const isMember = user.role === "member";
    if (isMember) {
      const ownerMatch =
        (existing.createdBy || "").toLowerCase() === user.email ||
        (existing.submittedByEmail || "").toLowerCase() === user.email;
      if (!ownerMatch) {
        return NextResponse.json(
          { error: "Members may only edit their own pending service submissions." },
          { status: 403 }
        );
      }
      if (existing.published || existing.approvalStatus === "approved") {
        return NextResponse.json(
          { error: "Approved live services can only be edited by an Admin." },
          { status: 403 }
        );
      }
    }

    const updates: Partial<ServiceItem> = {
      updatedAt: new Date().toISOString(),
    };

    if (typeof body.title === "string") {
      const cleanTitle = body.title.trim();
      if (!cleanTitle) {
        return NextResponse.json(
          { error: "Service title cannot be empty." },
          { status: 400 }
        );
      }
      updates.title = cleanTitle;
    }
    if (typeof body.category === "string") updates.category = body.category.trim();
    if (typeof body.tagline === "string") {
      const cleanTagline = body.tagline.trim();
      if (!cleanTagline) {
        return NextResponse.json(
          { error: "Service tagline cannot be empty." },
          { status: 400 }
        );
      }
      updates.tagline = cleanTagline;
    }
    if (typeof body.description === "string")
      updates.description = body.description.trim();
    if (typeof body.icon === "string") updates.icon = body.icon.trim();
    if (
      body.bentoSpan === "wide" ||
      body.bentoSpan === "tall" ||
      body.bentoSpan === "standard"
    ) {
      updates.bentoSpan = body.bentoSpan;
    }
    if (Array.isArray(body.deliverables)) {
      updates.deliverables = body.deliverables
        .map((d: unknown) => String(d).trim())
        .filter(Boolean);
    }
    if (typeof body.startingPrice === "string")
      updates.startingPrice = body.startingPrice.trim();
    if (typeof body.turnaround === "string")
      updates.turnaround = body.turnaround.trim();
    if (typeof body.mediaUrl === "string") {
      const rawUrl = body.mediaUrl.trim();
      const safeUrl = rawUrl
        ? sanitizeHttpUrl(rawUrl, { allowRelative: true })
        : "";
      if (rawUrl && !safeUrl) {
        return NextResponse.json(
          { error: "Media URL must be a valid http(s) URL." },
          { status: 400 }
        );
      }
      updates.mediaUrl = safeUrl;
    }
    if (body.mediaType === "image" || body.mediaType === "video") {
      updates.mediaType = body.mediaType;
    }
    if (body.order !== undefined) {
      updates.order = parseStrictOrder(body.order, Number(snap.data()?.order ?? 10));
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

    await ref.update(updates);

    const updatedSnap = await ref.get();
    const updatedService = {
      id: updatedSnap.id,
      ...(updatedSnap.data() as Omit<ServiceItem, "id">),
    };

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
      return NextResponse.json({
        ok: true,
        service: updatedService,
        pendingApproval: true,
        adminAlert,
      });
    }

    if (resolveStatus) {
      await resolveAdminNotificationsForItem(
        db,
        "service",
        updatedService.id,
        resolveStatus,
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

    return NextResponse.json({
      ok: true,
      service: updatedService,
      notificationResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update service.";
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
    return NextResponse.json({ error: "Invalid service ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("services").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Service not found." }, { status: 404 });
    }
    await ref.delete();
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete service.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
