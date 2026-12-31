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
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { LeadItem, ProjectItem, ProjectMessageItem } from "@/types/domain";

function sanitizeMessageForViewer(
  msg: ProjectMessageItem,
  role: "admin" | "member" | "client",
  viewerUid: string
): ProjectMessageItem {
  if (role === "client") {
    return {
      ...msg,
      assignedAdminEmails: [],
      assignedMemberEmails: [],
      senderEmail:
        msg.senderUid === viewerUid || msg.senderRole === "client"
          ? msg.senderEmail
          : "",
    };
  }
  return msg;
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
    const threadId = String(req.nextUrl.searchParams.get("threadId") || "").trim();
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      60,
      150
    );

    if (threadId) {
      const parts = threadId.split(":");
      if (parts.length !== 2) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Invalid threadId." }, { status: 400 }),
          startedAt,
          reqId
        );
      }
      const [prefix, targetId] = parts;
      if (
        (prefix !== "lead" && prefix !== "project") ||
        !isValidFirestoreId(targetId)
      ) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Invalid threadId." }, { status: 400 }),
          startedAt,
          reqId
        );
      }

      // Authorize against current parent document membership / ownership
      const colName = prefix === "project" ? "projects" : "leads";
      const targetSnap = await db.collection(colName).doc(targetId).get();
      if (!targetSnap.exists) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Conversation thread not found." },
            { status: 404 }
          ),
          startedAt,
          reqId
        );
      }

      const target = targetSnap.data() as Partial<LeadItem & ProjectItem>;
      const assignedMembers = Array.isArray(target.assignedMemberEmails)
        ? target.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
        : [];
      const ownerEmail = normalizeEmail(String(target.clientEmail || ""));

      if (user.role === "member" && !assignedMembers.includes(user.email)) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "You do not have access to this project thread." },
            { status: 403 }
          ),
          startedAt,
          reqId
        );
      }

      if (
        user.role === "client" &&
        ownerEmail !== user.email &&
        target.clientUid !== user.uid
      ) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "You can only access your own request conversations." },
            { status: 403 }
          ),
          startedAt,
          reqId
        );
      }

      const threadQuery = db.collection("project_messages").where("threadId", "==", threadId);
      const snap = await getQueryWithIndexFallback(
        threadQuery.orderBy("createdAt", "desc").limit(maxDocs),
        threadQuery.limit(Math.max(maxDocs, 200))
      );

      const messages = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProjectMessageItem, "id">),
        }))
        .filter((msg) => !(user.role === "client" && msg.kind === "system"))
        .map((msg) => sanitizeMessageForViewer(msg, user.role, user.uid))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs)
        .reverse();

      return attachObservabilityHeaders(
        NextResponse.json({ messages }),
        startedAt,
        reqId
      );
    }

    let rawMessages: ProjectMessageItem[] = [];
    if (user.role === "admin") {
      const snap = await db
        .collection("project_messages")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get();
      rawMessages = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProjectMessageItem, "id">),
      }));
    } else if (user.role === "member") {
      const memberQuery = db
        .collection("project_messages")
        .where("assignedMemberEmails", "array-contains", user.email);
      const snap = await getQueryWithIndexFallback(
        memberQuery.orderBy("createdAt", "desc").limit(maxDocs),
        memberQuery.limit(Math.max(maxDocs, 200))
      );
      const candidates = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProjectMessageItem, "id">),
      }));
      // Verify live assignment on parent records so revoked members cannot read historical threads
      const parentRefsMap = new Map<string, FirebaseFirestore.DocumentReference>();
      for (const msg of candidates) {
        if (
          (msg.targetType === "lead" || msg.targetType === "project") &&
          isValidFirestoreId(msg.targetId)
        ) {
          const key = `${msg.targetType}:${msg.targetId}`;
          if (!parentRefsMap.has(key)) {
            parentRefsMap.set(
              key,
              db
                .collection(msg.targetType === "project" ? "projects" : "leads")
                .doc(msg.targetId)
            );
          }
        }
      }
      const allowedParents = new Set<string>();
      if (parentRefsMap.size > 0) {
        const parentSnaps = await db.getAll(...Array.from(parentRefsMap.values()));
        for (const pSnap of parentSnaps) {
          if (!pSnap.exists) continue;
          const pData = pSnap.data() as Partial<LeadItem & ProjectItem>;
          const members = Array.isArray(pData.assignedMemberEmails)
            ? pData.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
            : [];
          if (members.includes(user.email)) {
            const prefix =
              pSnap.ref.parent.id === "projects" ? "project" : "lead";
            allowedParents.add(`${prefix}:${pSnap.id}`);
          }
        }
      }
      rawMessages = candidates.filter((m) =>
        allowedParents.has(`${m.targetType}:${m.targetId}`)
      );
    } else {
      const clientQuery = db
        .collection("project_messages")
        .where("clientEmail", "==", user.email);
      const snap = await getQueryWithIndexFallback(
        clientQuery.orderBy("createdAt", "desc").limit(maxDocs),
        clientQuery.limit(Math.max(maxDocs, 200))
      );
      rawMessages = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<ProjectMessageItem, "id">),
      }));
    }

    const messages = rawMessages
      .filter((msg) => !(user.role === "client" && msg.kind === "system"))
      .map((msg) => sanitizeMessageForViewer(msg, user.role, user.uid))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs)
      .reverse();

    return attachObservabilityHeaders(
      NextResponse.json({ messages }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load project messages.", {
      route: "/api/messages:GET",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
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

  const rl = await checkRateLimit({
    bucket: "messages-send",
    identifier: user.uid,
    limit: 40,
    windowMs: 60_000,
  });
  if (!rl.allowed) {
    return attachObservabilityHeaders(rl.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const claim = await claimIdempotencyKey({
    scope: `messages:create:${user.uid}`,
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
    const text = clampString(body.text, 4000);
    const rawAttachmentUrl = String(body.attachmentUrl || "").trim();
    const attachmentUrl = rawAttachmentUrl
      ? rawAttachmentUrl.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)
        ? normalizeStoredMediaUrl(rawAttachmentUrl)
        : sanitizeHttpUrl(rawAttachmentUrl)
      : "";

    if (rawAttachmentUrl && !attachmentUrl) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Attachment URL must be a valid http(s) URL." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const attachmentPublicId = resolveStoredPublicId(
      body.attachmentPublicId,
      attachmentUrl
    );
    const attachmentType =
      body.attachmentType === "video" ||
      body.attachmentType === "link" ||
      body.attachmentType === "file"
        ? body.attachmentType
        : "image";

    if (!isValidFirestoreId(targetId) || (!text && !attachmentUrl)) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Valid target project/request and message text are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const colName = targetType === "project" ? "projects" : "leads";
    const targetSnap = await db.collection(colName).doc(targetId).get();
    if (!targetSnap.exists) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Project or request thread not found." },
          { status: 404 }
        ),
        startedAt,
        reqId
      );
    }

    const target = targetSnap.data() as Partial<LeadItem & ProjectItem>;
    const clientEmail = normalizeEmail(String(target.clientEmail || ""));
    const assignedMemberEmails = Array.isArray(target.assignedMemberEmails)
      ? target.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
      : [];
    const assignedAdminEmails = Array.isArray(target.assignedAdminEmails)
      ? target.assignedAdminEmails.map(normalizeEmail).filter(Boolean)
      : [];

    if (user.role === "member" && !assignedMemberEmails.includes(user.email)) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Members can only chat on tasks assigned to them." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    if (
      user.role === "client" &&
      clientEmail !== user.email &&
      target.clientUid !== user.uid
    ) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Clients can only chat on their own requests." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    const targetTitle = clampString(
      targetType === "project"
        ? String(target.title || targetId)
        : target.referenceProjectTitle ||
            target.serviceTitles?.join(", ") ||
            `${target.clientName || "Client"} Request`,
      160
    );

    const now = new Date().toISOString();
    const msgRef = db.collection("project_messages").doc();

    const item: ProjectMessageItem = {
      id: msgRef.id,
      threadId: `${targetType}:${targetId}`,
      targetType,
      targetId,
      targetTitle,
      clientEmail,
      assignedAdminEmails,
      assignedMemberEmails,
      senderUid: user.uid,
      senderEmail: user.email,
      senderName: user.displayName,
      senderRole: user.role,
      kind: "chat",
      text: text || "Shared an attachment",
      ...(attachmentUrl ? { attachmentUrl, attachmentType } : {}),
      ...(attachmentUrl && attachmentPublicId ? { attachmentPublicId } : {}),
      createdAt: now,
    };

    await msgRef.set(item);
    const responseBody = {
      ok: true,
      message: sanitizeMessageForViewer(item, user.role, user.uid),
    };
    await completeIdempotencyKey(idemDocId, 201, responseBody);
    return attachObservabilityHeaders(
      NextResponse.json(responseBody, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    return safeApiError(err, "Failed to send message.", {
      route: "/api/messages:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}

async function deleteMatchingDocsInBatches(
  db: FirebaseFirestore.Firestore,
  baseQuery: FirebaseFirestore.Query,
  maxBatches = 25
): Promise<number> {
  let deleted = 0;
  for (let i = 0; i < maxBatches; i += 1) {
    const snap = await baseQuery.limit(400).get();
    if (snap.empty) break;
    const batch = db.batch();
    snap.docs.forEach((docSnap) => batch.delete(docSnap.ref));
    await batch.commit();
    deleted += snap.size;
    if (snap.size < 400) break;
  }
  return deleted;
}

export async function DELETE(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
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
    bucket: "admin-messages-delete",
    identifier: user.uid,
    limit: 30,
    windowMs: 5 * 60_000,
  });
  if (!rl.allowed) {
    return attachObservabilityHeaders(rl.response, startedAt, reqId);
  }

  try {
    const threadId = String(req.nextUrl.searchParams.get("threadId") || "").trim();
    const rawMode = String(req.nextUrl.searchParams.get("mode") || "messages_only").trim();
    const mode: "messages_only" | "thread_and_client" =
      rawMode === "thread_and_client" ? "thread_and_client" : "messages_only";

    const parts = threadId.split(":");
    if (parts.length !== 2) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Valid threadId is required." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    const [prefix, targetId] = parts;
    if (
      (prefix !== "lead" && prefix !== "project") ||
      !isValidFirestoreId(targetId)
    ) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Invalid threadId." }, { status: 400 }),
        startedAt,
        reqId
      );
    }

    if (mode === "thread_and_client" && prefix !== "lead") {
      return attachObservabilityHeaders(
        NextResponse.json(
          {
            error:
              "Portfolio projects cannot be deleted from Messages. Use Clear Messages Only here, or delete the project in the Portfolio tab.",
          },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const deletedMessages = await deleteMatchingDocsInBatches(
      db,
      db.collection("project_messages").where("threadId", "==", threadId)
    );

    let deletedLead = false;
    let deletedDeliverables = 0;

    if (mode === "thread_and_client" && prefix === "lead") {
      deletedDeliverables = await deleteMatchingDocsInBatches(
        db,
        db
          .collection("deliverables")
          .where("targetType", "==", "lead")
          .where("targetId", "==", targetId)
      );

      const leadRef = db.collection("leads").doc(targetId);
      const leadSnap = await leadRef.get();
      if (leadSnap.exists) {
        await leadRef.delete();
        deletedLead = true;
      }
    }

    logServerEvent("INFO", "messages.thread_deleted", {
      requestId: reqId,
      actorUid: user.uid,
      threadId,
      mode,
      deletedMessages,
      deletedDeliverables,
      deletedLead,
    });

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        threadId,
        mode,
        deletedMessages,
        deletedDeliverables,
        deletedLead,
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to delete conversation.", {
      route: "/api/messages:DELETE",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
