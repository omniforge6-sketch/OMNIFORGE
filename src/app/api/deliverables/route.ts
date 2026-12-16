import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  normalizeEmail,
  requireRole,
} from "@/lib/firebase/admin";
import {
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

function parseArtifacts(raw: unknown): DeliverableArtifact[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => Boolean(item && typeof item === "object" && (item as DeliverableArtifact).url))
    .map((item) => {
      const a = item as DeliverableArtifact;
      const safeUrl = sanitizeHttpUrl(String(a.url || ""));
      if (!safeUrl) return null;
      const type: DeliverableArtifact["type"] =
        a.type === "video" || a.type === "link" || a.type === "file"
          ? a.type
          : "image";
      return {
        url: safeUrl,
        ...(a.label ? { label: String(a.label).trim() } : {}),
        type,
      };
    })
    .filter((a): a is DeliverableArtifact => Boolean(a));
}

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      50,
      100
    );
    const statusFilter = req.nextUrl.searchParams.get("status");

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
      const bySubmitterBase = db
        .collection("deliverables")
        .where("submittedByEmail", "==", user.email);
      const [assignedSnap, bySubmitterSnap] = await Promise.all([
        db
          .collection("deliverables")
          .where("assignedMemberEmails", "array-contains", user.email)
          .limit(Math.max(maxDocs, 150))
          .get(),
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

    return NextResponse.json({ deliverables });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load deliverables.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin", "member"]);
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
    const summary = String(body.summary || "").trim();
    const rawLiveUrl = String(body.liveUrl || "").trim();
    const liveUrl = rawLiveUrl ? sanitizeHttpUrl(rawLiveUrl) : "";

    if (rawLiveUrl && !liveUrl) {
      return NextResponse.json(
        { error: "Live output URL must be a valid http(s) URL." },
        { status: 400 }
      );
    }

    const artifactUrls = parseArtifacts(body.artifactUrls);

    if (!isValidFirestoreId(targetId) || !summary) {
      return NextResponse.json(
        { error: "Valid target task/project and output summary are required." },
        { status: 400 }
      );
    }

    const colName = targetType === "project" ? "projects" : "leads";
    const targetSnap = await db.collection(colName).doc(targetId).get();
    if (!targetSnap.exists) {
      return NextResponse.json(
        { error: `Referenced ${targetType} was not found.` },
        { status: 404 }
      );
    }

    const targetData = targetSnap.data() as Partial<LeadItem & ProjectItem>;
    const assignedMembers = Array.isArray(targetData.assignedMemberEmails)
      ? targetData.assignedMemberEmails.map(normalizeEmail).filter(Boolean)
      : [];

    if (user.role === "member" && !assignedMembers.includes(user.email)) {
      return NextResponse.json(
        { error: "Members can only submit outputs for assigned tasks or projects." },
        { status: 403 }
      );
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

    const clientName = String(targetData.clientName || "").trim();
    const targetTitle =
      targetType === "project"
        ? String(targetData.title || targetId)
        : targetData.referenceProjectTitle ||
          targetData.serviceTitles?.join(", ") ||
          `${clientName || "Client"} Request`;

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

    await ref.set(submission);

    // Notify Admins in the project message thread cleanly
    const msgRef = db.collection("project_messages").doc();
    await msgRef.set({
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

    return NextResponse.json({ ok: true, deliverable: submission }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to submit deliverable.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
