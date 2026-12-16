import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import { invalidateShowcaseCache } from "@/lib/firestore-data";
import { isValidFirestoreId, parseJsonObject } from "@/lib/validation";
import type { FeedbackItem, FeedbackStatus } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid feedback ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const ref = db.collection("feedback").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Feedback not found." }, { status: 404 });
    }

    const updates: Partial<FeedbackItem> = {};

    if (body.status !== undefined) {
      if (
        body.status !== "pending" &&
        body.status !== "approved" &&
        body.status !== "rejected"
      ) {
        return NextResponse.json(
          { error: "Invalid feedback moderation status." },
          { status: 400 }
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
          return NextResponse.json({ error: "Invalid projectId." }, { status: 400 });
        }
        const proj = await db.collection("projects").doc(nextProjId).get();
        if (!proj.exists) {
          return NextResponse.json(
            { error: "Selected project no longer exists." },
            { status: 404 }
          );
        }
        updates.projectId = nextProjId;
        updates.projectTitle = String(proj.data()?.title || "");
      } else {
        updates.projectId = "";
        updates.projectTitle = "General Studio Collaboration";
      }
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "No valid feedback updates supplied." },
        { status: 400 }
      );
    }

    await ref.update(updates);
    invalidateShowcaseCache();
    const updatedSnap = await ref.get();
    return NextResponse.json({
      ok: true,
      feedback: { id: updatedSnap.id, ...updatedSnap.data() },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to moderate feedback.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
  if (!isValidFirestoreId(id)) {
    return NextResponse.json({ error: "Invalid feedback ID." }, { status: 400 });
  }

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  try {
    const ref = db.collection("feedback").doc(id);
    const snap = await ref.get();
    if (!snap.exists) {
      return NextResponse.json({ error: "Feedback not found." }, { status: 404 });
    }

    const item = snap.data() as FeedbackItem;
    if (
      user.role !== "admin" &&
      normalizeEmail(item.clientEmail || "") !== user.email
    ) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    await ref.delete();
    invalidateShowcaseCache();
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete feedback.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
