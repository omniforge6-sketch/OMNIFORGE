import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import type { FeedbackItem } from "@/types/domain";

export async function GET(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ feedback: [] });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ feedback: [] });

  const scope = req.nextUrl.searchParams.get("scope") || "approved";

  try {
    if (scope === "all") {
      const user = await verifyAuthFromRequest(req);
      if (!user || user.role !== "admin") {
        return NextResponse.json({ error: "Admin role required." }, { status: 403 });
      }
      const snap = await db.collection("feedback").get();
      const feedback = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FeedbackItem, "id">) }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      return NextResponse.json({ feedback });
    }

    if (scope === "mine") {
      const user = await verifyAuthFromRequest(req);
      if (!user) {
        return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      }
      const snap = await db
        .collection("feedback")
        .where("clientEmail", "==", user.email)
        .get();
      const feedback = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FeedbackItem, "id">) }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      return NextResponse.json({ feedback });
    }

    const snap = await db
      .collection("feedback")
      .where("status", "==", "approved")
      .get();
    const feedback = snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<FeedbackItem, "id">) }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    return NextResponse.json({ feedback });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load feedback.";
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

  try {
    const body = await req.json();
    const projectId = String(body?.projectId || "").trim();
    const comment = String(body?.comment || "").trim();
    const clientName = String(body?.clientName || user.displayName || "").trim();
    const clientCompany = String(body?.clientCompany || "").trim();
    const ratingNum = Math.min(5, Math.max(1, Number(body?.rating || 5)));

    if (!comment || comment.length < 6) {
      return NextResponse.json(
        { error: "Please write a brief review (at least 6 characters)." },
        { status: 400 }
      );
    }

    let projectTitle = String(body?.projectTitle || "").trim();
    if (projectId) {
      const projSnap = await db.collection("projects").doc(projectId).get();
      if (projSnap.exists) {
        projectTitle = String(projSnap.data()?.title || projectTitle);
      }
    }

    const settings = await getSiteSettings();
    const requiresModeration = settings.requireFeedbackModeration !== false;
    const initialStatus =
      user.role === "admin" || !requiresModeration ? "approved" : "pending";

    const now = new Date().toISOString();
    const ref = db.collection("feedback").doc();

    const item: FeedbackItem = {
      id: ref.id,
      projectId,
      projectTitle: projectTitle || "General Studio Collaboration",
      clientUid: user.uid,
      clientEmail: user.email,
      clientName: clientName || user.email.split("@")[0],
      clientCompany,
      rating: ratingNum,
      comment,
      status: initialStatus,
      createdAt: now,
      ...(initialStatus === "approved"
        ? { moderatedAt: now, moderatedBy: user.email }
        : {}),
    };

    await ref.set(item);
    return NextResponse.json(
      {
        ok: true,
        feedback: item,
        requiresModeration: initialStatus === "pending",
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit feedback.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
