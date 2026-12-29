import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import { resolveStoredPublicId } from "@/lib/cloudinary-assets";
import {
  normalizeStoredMediaUrl,
  PRIVATE_MEDIA_ROUTE_PREFIX,
} from "@/lib/private-media";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidEmailAddress,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type {
  DeliverableArtifact,
  DeliverableSubmission,
  LeadItem,
  ProjectItem,
} from "@/types/domain";

const VALID_DELIVERABLE_STATUSES = new Set([
  "pending_verification",
  "verified",
  "revision_requested",
  "sent_to_client",
]);

function parseArtifacts(raw: unknown): DeliverableArtifact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => Boolean(item && typeof item === "object" && (item as DeliverableArtifact).url))
    .slice(0, 20)
    .map((item) => {
      const a = item as DeliverableArtifact;
      const rawUrl = String(a.url || "").trim();
      const safeUrl = rawUrl.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)
        ? normalizeStoredMediaUrl(rawUrl)
        : sanitizeHttpUrl(rawUrl);
      if (!safeUrl) return null;
      const type: DeliverableArtifact["type"] =
        a.type === "video" || a.type === "link" || a.type === "file"
          ? a.type
          : "image";
      const label = clampString(a.label, 120);
      const publicId = resolveStoredPublicId(a.publicId, safeUrl);
      return {
        url: safeUrl,
        ...(publicId ? { publicId } : {}),
        ...(label ? { label } : {}),
        type,
      };
    })
    .filter((a): a is DeliverableArtifact => Boolean(a));
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member", "client"]);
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

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      50,
      100
    );
    const statusFilter = String(req.nextUrl.searchParams.get("status") || "").trim();
    if (statusFilter && !VALID_DELIVERABLE_STATUSES.has(statusFilter)) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Invalid deliverable status filter." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    let deliverables: DeliverableSubmission[] = [];
    if (user.role === "admin") {
      const snap = statusFilter
        ? await getQueryWithIndexFallback(
            db
              .collection("deliverables")
              .where("status", "==", statusFilter)
              .orderBy("createdAt", "desc")
              .limit(maxDocs),
            db
              .collection("deliverables")
              .where("status", "==", statusFilter)
              .limit(Math.max(maxDocs, 150))
          )
        : await db
            .collection("deliverables")
            .orderBy("createdAt", "desc")
            .limit(maxDocs)
            .get();
      deliverables = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliverableSubmission, "id">),
        }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
    } else if (user.role === "member") {
      const assignedBase = db
        .collection("deliverables")
        .where("assignedMemberEmails", "array-contains", user.email);
      const bySubmitterBase = db
        .collection("deliverables")
        .where("submittedByEmail", "==", user.email);
      const [assignedSnap, bySubmitterSnap] = await Promise.all([
        getQueryWithIndexFallback(
          assignedBase.orderBy("createdAt", "desc").limit(maxDocs),
          assignedBase.limit(Math.max(maxDocs, 150))
        ),
        getQueryWithIndexFallback(
          bySubmitterBase.orderBy("createdAt", "desc").limit(maxDocs),
          bySubmitterBase.limit(Math.max(maxDocs, 150))
        ),
      ]);
      const map = new Map<string, DeliverableSubmission>();
      for (const d of [...assignedSnap.docs, ...bySubmitterSnap.docs]) {
        const item = { id: d.id, ...(d.data() as Omit<DeliverableSubmission, "id">) };
        if (!statusFilter || item.status === statusFilter) {
          map.set(d.id, item);
        }
      }
      deliverables = Array.from(map.values())
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
    } else {
      const clientBase = db
        .collection("deliverables")
        .where("clientEmail", "==", user.email)
        .where("status", "==", "sent_to_client");
      const snap = await getQueryWithIndexFallback(
        clientBase.orderBy("createdAt", "desc").limit(maxDocs),
        clientBase.limit(Math.max(maxDocs, 150))
      );
      deliverables = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<DeliverableSubmission, "id">),
        }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
    }

    return attachObservabilityHeaders(
      NextResponse.json({ deliverables }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load deliverables.", {
      route: "/api/deliverables:GET",
      req,
      actorUid: user.uid,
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
    bucket: "deliverables-create",
    identifier: user.uid,
    limit: 20,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return attachObservabilityHeaders(rl.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const claim = await claimIdempotencyKey({
    scope: `deliverables:create:${user.uid}`,
    key: readIdempotencyKey(req),
  });
  if (!claim.proceed) {
    return attachObservabilityHeaders(claim.replayResponse, startedAt, reqId);
  }
  const idemDocId = claim.docId;

  try {
    const rawTargetType = String(body.targetType || "").trim();
    if (rawTargetType !== "project" && rawTargetType !== "lead") {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "targetType must be either 'lead' or 'project'." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    const targetType = rawTargetType;
    const targetId = String(body.targetId || "").trim();
    const summary = clampString(body.summary, 4000);
    const rawLiveUrl = String(body.liveUrl || "").trim();
    const liveUrl = rawLiveUrl ? sanitizeHttpUrl(rawLiveUrl) : "";

    if (rawLiveUrl && !liveUrl) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Live output URL must be a valid http(s) URL." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const artifactUrls = parseArtifacts(body.artifactUrls);

    if (!isValidFirestoreId(targetId) || !summary) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Valid target task/project and output summary are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const colName = targetType === "project" ? "projects" : "leads";
    const targetRef = db.collection(colName).doc(targetId);

    const txOutcome = await db.runTransaction(async (tx) => {
      const targetSnap = await tx.get(targetRef);
      if (!targetSnap.exists) {
        return { kind: "not_found" as const };
      }

      const targetData = targetSnap.data() as Partial<LeadItem & ProjectItem>;
      const assignedMembers = Array.isArray(targetData.assignedMemberEmails)
        ? targetData.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
        : [];

      if (user.role === "member" && !assignedMembers.includes(user.email)) {
        return { kind: "forbidden" as const };
      }

      // Leads carry authoritative clientEmail; only Admin may specify override email for project deliverables
      const requestedClientEmail =
        user.role === "admin" && isValidEmailAddress(String(body.clientEmail || ""))
          ? normalizeEmail(String(body.clientEmail))
          : "";
      const clientEmail =
        targetType === "lead"
          ? normalizeEmail(String(targetData.clientEmail || ""))
          : requestedClientEmail || normalizeEmail(String(targetData.clientEmail || ""));

      const clientName = clampString(targetData.clientName, 120);
      const targetTitle = clampString(
        targetType === "project"
          ? String(targetData.title || targetId)
          : targetData.referenceProjectTitle ||
              targetData.serviceTitles?.join(", ") ||
              `${clientName || "Client"} Request`,
        160
      );

      const now = new Date().toISOString();
      const ref = db.collection("deliverables").doc();

      const submission: DeliverableSubmission = {
        id: ref.id,
        targetType,
        targetId,
        targetTitle,
        clientEmail,
        clientName,
        assignedMemberEmails: assignedMembers,
        submittedByEmail: user.email,
        submittedByName: user.displayName,
        submittedByRole: user.role,
        summary,
        artifactUrls,
        ...(liveUrl ? { liveUrl } : {}),
        status: "pending_verification",
        createdAt: now,
        updatedAt: now,
      };

      const msgRef = db.collection("project_messages").doc();
      tx.set(ref, submission);
      tx.set(msgRef, {
        id: msgRef.id,
        threadId: `${targetType}:${targetId}`,
        targetType,
        targetId,
        targetTitle,
        clientEmail,
        assignedAdminEmails: Array.isArray(targetData.assignedAdminEmails)
          ? targetData.assignedAdminEmails.map(normalizeEmail).filter(Boolean)
          : [],
        assignedMemberEmails: assignedMembers,
        senderUid: user.uid,
        senderEmail: user.email,
        senderName: user.displayName,
        senderRole: user.role,
        kind: "system",
        text: `${user.displayName} submitted a deliverable for Admin verification: "${summary.slice(0, 140)}"`,
        deliverableId: ref.id,
        createdAt: now,
      });

      return { kind: "ok" as const, submission };
    });

    if (txOutcome.kind === "not_found") {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: `Referenced ${targetType} was not found.` },
          { status: 404 }
        ),
        startedAt,
        reqId
      );
    }

    if (txOutcome.kind === "forbidden") {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Members can only submit outputs for assigned tasks or projects." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    const responseBody = { ok: true, deliverable: txOutcome.submission };
    await completeIdempotencyKey(idemDocId, 201, responseBody);
    return attachObservabilityHeaders(
      NextResponse.json(responseBody, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    return safeApiError(err, "Failed to submit deliverable.", {
      route: "/api/deliverables:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
