import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  getSiteSettings,
  invalidateShowcaseCache,
} from "@/lib/firestore-data";
import { getRequestBaseUrl, sendVerifiedDeliveryEmail } from "@/lib/mailer";
import {
  isValidEmailAddress,
  isValidFirestoreId,
  parseJsonObject,
} from "@/lib/validation";
import type { DeliverableSubmission, LeadItem, ProjectItem } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid deliverable ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("deliverables").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
    }

    const existing = snap.data() as DeliverableSubmission;
    const action = String(body.action || "").trim();
    const adminReviewNote =
      typeof body.adminReviewNote === "string"
        ? body.adminReviewNote.trim()
        : existing.adminReviewNote || "";
    const now = new Date().toISOString();

    const colName = existing.targetType === "project" ? "projects" : "leads";
    const targetRef = db.collection(colName).doc(existing.targetId);
    const targetSnap = isValidFirestoreId(existing.targetId)
      ? await targetRef.get()
      : null;
    const targetData =
      targetSnap && targetSnap.exists
        ? (targetSnap.data() as Partial<LeadItem & ProjectItem>)
        : null;
    const liveMembers = Array.isArray(targetData?.assignedMemberEmails)
      ? targetData.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
      : existing.assignedMemberEmails || [];
    const liveAdmins = Array.isArray(targetData?.assignedAdminEmails)
      ? targetData.assignedAdminEmails.map(normalizeEmail).filter(Boolean)
      : [user.email];

    if (action === "verify") {
      if (existing.status === "sent_to_client") {
        return NextResponse.json(
          { error: "This deliverable has already been delivered to the client." },
          { status: 400 }
        );
      }

      const candidateClientEmail = normalizeEmail(
        String(body.clientEmail || "")
      );
      if (candidateClientEmail && !isValidEmailAddress(candidateClientEmail)) {
        return NextResponse.json(
          { error: "Please provide a valid client email address." },
          { status: 400 }
        );
      }

      const updates: Partial<DeliverableSubmission> = {
        status: "verified",
        adminReviewNote,
        verifiedByEmail: user.email,
        verifiedAt: now,
        updatedAt: now,
        ...(candidateClientEmail ? { clientEmail: candidateClientEmail } : {}),
      };
      await ref.update(updates);
      const updated = await ref.get();
      return NextResponse.json({
        ok: true,
        deliverable: { id: updated.id, ...updated.data() },
      });
    }

    if (action === "request_revision") {
      if (existing.status === "sent_to_client") {
        return NextResponse.json(
          { error: "Cannot request revision on an already delivered output." },
          { status: 400 }
        );
      }

      const note =
        adminReviewNote || "Admin requested revisions before client delivery.";
      const updates: Partial<DeliverableSubmission> = {
        status: "revision_requested",
        adminReviewNote: note,
        updatedAt: now,
      };
      await ref.update(updates);

      const msgRef = db.collection("project_messages").doc();
      await msgRef.set({
        id: msgRef.id,
        threadId: `${existing.targetType}:${existing.targetId}`,
        targetType: existing.targetType,
        targetId: existing.targetId,
        targetTitle: existing.targetTitle,
        clientEmail: existing.clientEmail || "",
        assignedAdminEmails: liveAdmins,
        assignedMemberEmails: liveMembers,
        senderUid: user.uid,
        senderEmail: user.email,
        senderName: user.displayName,
        senderRole: user.role,
        kind: "system",
        text: `Admin requested revision on submitted output: "${note}"`,
        deliverableId: existing.id,
        createdAt: now,
      });

      const updated = await ref.get();
      return NextResponse.json({
        ok: true,
        deliverable: { id: updated.id, ...updated.data() },
      });
    }

    if (action === "send_to_client") {
      if (existing.status !== "verified") {
        return NextResponse.json(
          {
            error:
              existing.status === "sent_to_client"
                ? "Deliverable has already been delivered to the client Message Box."
                : "Please verify this output first before sending it to the client.",
          },
          { status: 400 }
        );
      }

      const clientEmailOverride = normalizeEmail(
        String(body.clientEmail || existing.clientEmail || "")
      );
      if (!isValidEmailAddress(clientEmailOverride)) {
        return NextResponse.json(
          { error: "A valid client email is required to deliver to their Message Box." },
          { status: 400 }
        );
      }

      await ref.update({
        status: "sent_to_client",
        clientEmail: clientEmailOverride,
        adminReviewNote,
        sentByEmail: user.email,
        sentToClientAt: now,
        updatedAt: now,
      });

      // Mark parent lead/project completed
      if (targetSnap && targetSnap.exists) {
        await targetRef.update({ status: "completed", updatedAt: now });
        if (existing.targetType === "project") {
          invalidateShowcaseCache();
        }
      }

      const primaryArtifact = existing.artifactUrls?.[0];
      const msgRef = db.collection("project_messages").doc();
      const deliveryBody = [
        existing.summary,
        adminReviewNote ? `Admin Verification Note: ${adminReviewNote}` : "",
        existing.liveUrl ? `Live URL: ${existing.liveUrl}` : "",
      ]
        .filter(Boolean)
        .join("\n\n");

      await msgRef.set({
        id: msgRef.id,
        threadId: `${existing.targetType}:${existing.targetId}`,
        targetType: existing.targetType,
        targetId: existing.targetId,
        targetTitle: existing.targetTitle,
        clientEmail: clientEmailOverride,
        assignedAdminEmails: liveAdmins,
        assignedMemberEmails: liveMembers,
        senderUid: user.uid,
        senderEmail: user.email,
        senderName: user.displayName,
        senderRole: user.role,
        kind: "verified_delivery",
        text: deliveryBody,
        ...(primaryArtifact?.url
          ? {
              attachmentUrl: primaryArtifact.url,
              attachmentType: primaryArtifact.type,
            }
          : existing.liveUrl
            ? { attachmentUrl: existing.liveUrl, attachmentType: "link" }
            : {}),
        deliverableId: existing.id,
        createdAt: now,
      });

      let emailSent = false;
      try {
        const settings = await getSiteSettings();
        const res = await sendVerifiedDeliveryEmail({
          clientEmail: clientEmailOverride,
          clientName: existing.clientName,
          projectTitle: existing.targetTitle,
          summary: deliveryBody,
          liveUrl: existing.liveUrl || primaryArtifact?.url,
          brandName: settings.brandName || "OMNIFORGE",
          appBaseUrl: getRequestBaseUrl(req),
        });
        emailSent = res.sent;
      } catch {
        // Non-fatal if SMTP isn't configured
      }

      const updated = await ref.get();
      return NextResponse.json({
        ok: true,
        emailSent,
        deliverable: { id: updated.id, ...updated.data() },
      });
    }

    return NextResponse.json({ error: "Unsupported deliverable action." }, { status: 400 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to update deliverable.";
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
    return NextResponse.json({ error: "Invalid deliverable ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("deliverables").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Deliverable not found." }, { status: 404 });
    }
    await ref.delete();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to delete deliverable.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
