import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import {
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
  sanitizeHttpUrl,
} from "@/lib/validation";
import type { LeadItem, ProjectItem, ProjectMessageItem } from "@/types/domain";

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const threadId = String(req.nextUrl.searchParams.get("threadId") || "").trim();
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      60,
      150
    );

    if (threadId) {
      const [prefix, targetId] = threadId.split(":");
      if (
        (prefix !== "lead" && prefix !== "project") ||
        !isValidFirestoreId(targetId)
      ) {
        return NextResponse.json({ error: "Invalid threadId." }, { status: 400 });
      }

      // Authorize against current parent document membership / ownership
      const colName = prefix === "project" ? "projects" : "leads";
      const targetSnap = await db.collection(colName).doc(targetId).get();
      if (!targetSnap.exists) {
        return NextResponse.json(
          { error: "Conversation thread not found." },
          { status: 404 }
        );
      }

      const target = targetSnap.data() as Partial<LeadItem & ProjectItem>;
      const assignedMembers = Array.isArray(target.assignedMemberEmails)
        ? target.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
        : [];
      const ownerEmail = normalizeEmail(String(target.clientEmail || ""));

      if (user.role === "member" && !assignedMembers.includes(user.email)) {
        return NextResponse.json(
          { error: "You do not have access to this project thread." },
          { status: 403 }
        );
      }

      if (
        user.role === "client" &&
        ownerEmail !== user.email &&
        target.clientUid !== user.uid
      ) {
        return NextResponse.json(
          { error: "You can only access your own request conversations." },
          { status: 403 }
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
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs)
        .reverse();

      return NextResponse.json({ messages });
    }

    let snap;
    if (user.role === "admin") {
      snap = await db
        .collection("project_messages")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get();
    } else if (user.role === "member") {
      const memberQuery = db
        .collection("project_messages")
        .where("assignedMemberEmails", "array-contains", user.email);
      snap = await getQueryWithIndexFallback(
        memberQuery.orderBy("createdAt", "desc").limit(maxDocs),
        memberQuery.limit(Math.max(maxDocs, 200))
      );
    } else {
      const clientQuery = db
        .collection("project_messages")
        .where("clientEmail", "==", user.email);
      snap = await getQueryWithIndexFallback(
        clientQuery.orderBy("createdAt", "desc").limit(maxDocs),
        clientQuery.limit(Math.max(maxDocs, 200))
      );
    }

    const messages = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ProjectMessageItem, "id">) }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs)
      .reverse();

    return NextResponse.json({ messages });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load project messages.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const rawTargetType = String(body.targetType || "").trim();
    if (rawTargetType !== "project" && rawTargetType !== "lead") {
      return NextResponse.json(
        { error: "targetType must be either 'lead' or 'project'." },
        { status: 400 }
      );
    }
    const targetType = rawTargetType;
    const targetId = String(body.targetId || "").trim();
    const text = String(body.text || "").trim().slice(0, 4000);
    const rawAttachmentUrl = String(body.attachmentUrl || "").trim();
    const attachmentUrl = rawAttachmentUrl ? sanitizeHttpUrl(rawAttachmentUrl) : "";

    if (rawAttachmentUrl && !attachmentUrl) {
      return NextResponse.json(
        { error: "Attachment URL must be a valid http(s) URL." },
        { status: 400 }
      );
    }

    const attachmentType =
      body.attachmentType === "video" ||
      body.attachmentType === "link" ||
      body.attachmentType === "file"
        ? body.attachmentType
        : "image";

    if (!isValidFirestoreId(targetId) || (!text && !attachmentUrl)) {
      return NextResponse.json(
        { error: "Valid target project/request and message text are required." },
        { status: 400 }
      );
    }

    const colName = targetType === "project" ? "projects" : "leads";
    const targetSnap = await db.collection(colName).doc(targetId).get();
    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: "Project or request thread not found." },
        { status: 404 }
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
      return NextResponse.json(
        { error: "Members can only chat on tasks assigned to them." },
        { status: 403 }
      );
    }

    if (
      user.role === "client" &&
      clientEmail !== user.email &&
      target.clientUid !== user.uid
    ) {
      return NextResponse.json(
        { error: "Clients can only chat on their own requests." },
        { status: 403 }
      );
    }

    const targetTitle =
      targetType === "project"
        ? String(target.title || targetId)
        : target.referenceProjectTitle ||
          target.serviceTitles?.join(", ") ||
          `${target.clientName || "Client"} Request`;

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
      createdAt: now,
    };

    await msgRef.set(item);
    return NextResponse.json({ ok: true, message: item }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send message.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
