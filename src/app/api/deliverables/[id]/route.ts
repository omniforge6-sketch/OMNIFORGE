import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  getSiteSettings,
  invalidateShowcaseCache,
} from "@/lib/firestore-data";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import { getRequestBaseUrl, sendVerifiedDeliveryEmail } from "@/lib/mailer";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidEmailAddress,
  isValidFirestoreId,
  parseJsonObject,
} from "@/lib/validation";
import type { DeliverableSubmission, LeadItem, ProjectItem } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid deliverable ID." }, { status: 400 }),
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

  const rl = await checkRateLimit({
    bucket: "deliverables-mutate",
    identifier: user.uid,
    limit: 40,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return attachObservabilityHeaders(rl.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const action = String(body.action || "").trim();
  const claim = await claimIdempotencyKey({
    scope: `deliverables:patch:${id}:${action}:${user.uid}`,
    key: readIdempotencyKey(req),
  });
  if (!claim.proceed) {
    return attachObservabilityHeaders(claim.replayResponse, startedAt, reqId);
  }
  const idemDocId = claim.docId;

  try {
    const ref = db.collection("deliverables").doc(id);
    const hasReviewNoteInput = typeof body.adminReviewNote === "string";
    const incomingReviewNote = hasReviewNoteInput
      ? clampString(body.adminReviewNote, 2000)
      : "";
    const candidateClientEmail = normalizeEmail(String(body.clientEmail || ""));

    if (
      action !== "verify" &&
      action !== "request_revision" &&
      action !== "send_to_client"
    ) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Unsupported deliverable action." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    if (
      action === "verify" &&
      candidateClientEmail &&
      !isValidEmailAddress(candidateClientEmail)
    ) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Please provide a valid client email address." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const txResult = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        return { kind: "error" as const, status: 404, error: "Deliverable not found." };
      }

      const existing = snap.data() as DeliverableSubmission;
      const adminReviewNote = hasReviewNoteInput
        ? incomingReviewNote
        : existing.adminReviewNote || "";
      const now = new Date().toISOString();

      const colName = existing.targetType === "project" ? "projects" : "leads";
      const targetRef = isValidFirestoreId(existing.targetId)
        ? db.collection(colName).doc(existing.targetId)
        : null;
      const targetSnap = targetRef ? await tx.get(targetRef) : null;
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
          return {
            kind: "error" as const,
            status: 400,
            error: "This deliverable has already been delivered to the client.",
          };
        }

        const updatedDeliverable: DeliverableSubmission = {
          ...existing,
          id,
          status: "verified",
          adminReviewNote,
          verifiedByEmail: user.email,
          verifiedAt: now,
          updatedAt: now,
          ...(candidateClientEmail ? { clientEmail: candidateClientEmail } : {}),
        };
        tx.update(ref, {
          status: "verified",
          adminReviewNote,
          verifiedByEmail: user.email,
          verifiedAt: now,
          updatedAt: now,
          ...(candidateClientEmail ? { clientEmail: candidateClientEmail } : {}),
        });
        return { kind: "verified" as const, deliverable: updatedDeliverable };
      }

      if (action === "request_revision") {
        if (existing.status === "sent_to_client") {
          return {
            kind: "error" as const,
            status: 400,
            error: "Cannot request revision on an already delivered output.",
          };
        }

        const note =
          adminReviewNote || "Admin requested revisions before client delivery.";
        tx.update(ref, {
          status: "revision_requested",
          adminReviewNote: note,
          updatedAt: now,
        });

        const msgRef = db.collection("project_messages").doc();
        tx.set(msgRef, {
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
          deliverableId: id,
          createdAt: now,
        });

        const updatedDeliverable: DeliverableSubmission = {
          ...existing,
          id,
          status: "revision_requested",
          adminReviewNote: note,
          updatedAt: now,
        };
        return { kind: "revision_requested" as const, deliverable: updatedDeliverable };
      }

      // send_to_client
      if (existing.status !== "verified") {
        return {
          kind: "error" as const,
          status: 400,
          error:
            existing.status === "sent_to_client"
              ? "Deliverable has already been delivered to the client Message Box."
              : "Please verify this output first before sending it to the client.",
        };
      }

      const clientEmailOverride = normalizeEmail(
        String(body.clientEmail || existing.clientEmail || "")
      );
      if (!isValidEmailAddress(clientEmailOverride)) {
        return {
          kind: "error" as const,
          status: 400,
          error:
            "A valid client email is required to deliver to their Message Box.",
        };
      }

      tx.update(ref, {
        status: "sent_to_client",
        clientEmail: clientEmailOverride,
        adminReviewNote,
        sentByEmail: user.email,
        sentToClientAt: now,
        updatedAt: now,
      });

      if (targetRef && targetSnap && targetSnap.exists) {
        tx.update(targetRef, { status: "completed", updatedAt: now });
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

      tx.set(msgRef, {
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
        deliverableId: id,
        createdAt: now,
      });

      const updatedDeliverable: DeliverableSubmission = {
        ...existing,
        id,
        status: "sent_to_client",
        clientEmail: clientEmailOverride,
        adminReviewNote,
        sentByEmail: user.email,
        sentToClientAt: now,
        updatedAt: now,
      };

      return {
        kind: "sent" as const,
        deliverable: updatedDeliverable,
        clientEmailOverride,
        deliveryBody,
        primaryArtifactUrl: primaryArtifact?.url,
        shouldInvalidateShowcase:
          Boolean(targetSnap?.exists) && existing.targetType === "project",
      };
    });

    if (txResult.kind === "error") {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json({ error: txResult.error }, { status: txResult.status }),
        startedAt,
        reqId
      );
    }

    if (txResult.kind === "verified" || txResult.kind === "revision_requested") {
      const responseBody = { ok: true, deliverable: txResult.deliverable };
      await completeIdempotencyKey(idemDocId, 200, responseBody);
      return attachObservabilityHeaders(
        NextResponse.json(responseBody),
        startedAt,
        reqId
      );
    }

    if (txResult.shouldInvalidateShowcase) {
      invalidateShowcaseCache();
    }

    let emailSent = false;
    try {
      const settings = await getSiteSettings();
      const res = await sendVerifiedDeliveryEmail({
        clientEmail: txResult.clientEmailOverride,
        clientName: txResult.deliverable.clientName,
        projectTitle: txResult.deliverable.targetTitle,
        summary: txResult.deliveryBody,
        liveUrl: txResult.deliverable.liveUrl || txResult.primaryArtifactUrl,
        brandName: settings.brandName || "OMNIFORGE",
        appBaseUrl: getRequestBaseUrl(req),
      });
      emailSent = res.sent;
      if (!res.sent && res.error) {
        logServerEvent("WARN", "verified_delivery_mail_failed", {
          route: "/api/deliverables/[id]:PATCH",
          requestId: reqId,
          deliverableId: id,
          error: res.error,
        });
      }
    } catch (mailErr) {
      logServerEvent("WARN", "verified_delivery_mail_exception", {
        route: "/api/deliverables/[id]:PATCH",
        requestId: reqId,
        deliverableId: id,
        error: mailErr instanceof Error ? mailErr.message : String(mailErr),
      });
    }

    const responseBody = {
      ok: true,
      emailSent,
      deliverable: txResult.deliverable,
    };
    await completeIdempotencyKey(idemDocId, 200, responseBody);
    return attachObservabilityHeaders(
      NextResponse.json(responseBody),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    return safeApiError(err, "Failed to update deliverable.", {
      route: "/api/deliverables/[id]:PATCH",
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
      NextResponse.json({ error: "Invalid deliverable ID." }, { status: 400 }),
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
    const ref = db.collection("deliverables").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Deliverable not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }
    await ref.delete();
    return attachObservabilityHeaders(
      NextResponse.json({ ok: true }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete deliverable.", {
      route: "/api/deliverables/[id]:DELETE",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}
