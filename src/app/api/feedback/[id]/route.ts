import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import type { FeedbackItem, FeedbackStatus } from "@/types/domain";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const { id } = await context.params;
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

    const body = await req.json();
    const updates: Partial<FeedbackItem> = {};

    if (
      body?.status === "pending" ||
      body?.status === "approved" ||
      body?.status === "rejected"
    ) {
      updates.status = body.status as FeedbackStatus;
      updates.moderatedAt = new Date().toISOString();
      updates.moderatedBy = user.email;
    }

    if (typeof body?.projectId === "string") {
      updates.projectId = body.projectId.trim();
      if (updates.projectId) {
        const proj = await db.collection("projects").doc(updates.projectId).get();
        if (proj.exists) {
          updates.projectTitle = String(proj.data()?.title || "");
        }
      } else {
        updates.projectTitle = "General Studio Collaboration";
      }
    }

    await ref.update(updates);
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
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const ref = db.collection("feedback").doc(id);
  const snap = await ref.get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Feedback not found." }, { status: 404 });
  }

  const item = snap.data() as FeedbackItem;
  if (user.role !== "admin" && item.clientEmail !== user.email) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  await ref.delete();
  return NextResponse.json({ ok: true });
}
