import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import { isValidFirestoreId, parseJsonObject } from "@/lib/validation";
import type { FeedbackItem, FeedbackStatus } from "@/types/domain";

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
      NextResponse.json({ error: "Invalid feedback ID." }, { status: 400 }),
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
    const ref = db.collection("feedback").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Feedback not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    const updates: Partial<FeedbackItem> = {};

    if (body.status !== undefined) {
      if (
        body.status !== "pending" &&
        body.status !== "approved" &&
        body.status !== "rejected"
      ) {
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Invalid feedback moderation status." },
            { status: 400 }
          ),
          startedAt,
          reqId
        );
      }
      updates.status = body.status as FeedbackStatus;
      updates.moderatedAt = new Date().toISOString();
      updates.moderatedBy = user.email;
    }

    if (typeof body.projectId === "string") {
      const nextProjId = body.projectId.trim();
      if (nextProjId) {
        if (!isValidFirestoreId(nextProjId)) {
          return attachObservabilityHeaders(
            NextResponse.json({ error: "Invalid projectId." }, { status: 400 }),
            startedAt,
            reqId
          );
        }
        const proj = await db.collection("projects").doc(nextProjId).get();
        if (!proj.exists) {
          return attachObservabilityHeaders(
            NextResponse.json(
              { error: "Selected project no longer exists." },
              { status: 404 }
            ),
            startedAt,
            reqId
          );
        }
        updates.projectId = nextProjId;
        updates.projectTitle = String(proj.data()?.title || "").slice(0, 160);
      } else {
        updates.projectId = "";
        updates.projectTitle = "General Studio Collaboration";
      }
    }

    if (Object.keys(updates).length === 0) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "No valid feedback updates supplied." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    await ref.update(updates);
    invalidateShowcaseCache();
    const updatedSnap = await ref.get();
    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        feedback: { id: updatedSnap.id, ...updatedSnap.data() },
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to moderate feedback.", {
      route: "/api/feedback/[id]:PATCH",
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
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid feedback ID." }, { status: 400 }),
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
    const ref = db.collection("feedback").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Feedback not found." }, { status: 404 }),
        startedAt,
        reqId
      );
    }

    const item = snap.data() as FeedbackItem;
    if (
      user.role !== "admin" &&
      normalizeEmail(item.clientEmail || "") !== user.email
    ) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Forbidden." }, { status: 403 }),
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
    return safeApiError(err, "Failed to delete feedback.", {
      route: "/api/feedback/[id]:DELETE",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
