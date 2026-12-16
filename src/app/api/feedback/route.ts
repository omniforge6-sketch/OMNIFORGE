import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { getSiteSettings, invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  clampRating,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { FeedbackItem } from "@/types/domain";

export async function GET(req: NextRequest) {
  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ feedback: [] });
  }

  const db = getAdminDb();
  if (!db) return NextResponse.json({ feedback: [] });

  const scope = req.nextUrl.searchParams.get("scope") || "approved";
  if (scope !== "approved" && scope !== "mine" && scope !== "all") {
    return NextResponse.json({ error: "Invalid feedback scope." }, { status: 400 });
  }
  const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 40, 100);

  try {
    if (scope === "all") {
      const user = await verifyAuthFromRequest(req);
      if (!user) {
        return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      }
      if (user.role !== "admin") {
        return NextResponse.json({ error: "Admin role required." }, { status: 403 });
      }
      const snap = await db
        .collection("feedback")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get();
      const feedback = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FeedbackItem, "id">),
      }));
      return NextResponse.json({ feedback });
    }

    if (scope === "mine") {
      const user = await verifyAuthFromRequest(req);
      if (!user) {
        return NextResponse.json({ error: "Authentication required." }, { status: 401 });
      }
      const mineBase = db.collection("feedback").where("clientEmail", "==", user.email);
      const snap = await getQueryWithIndexFallback(
        mineBase.orderBy("createdAt", "desc").limit(maxDocs),
        mineBase.limit(Math.max(maxDocs, 150))
      );
      const feedback = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FeedbackItem, "id">),
        }))
        .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
        .slice(0, maxDocs);
      return NextResponse.json({ feedback });
    }

    const approvedBase = db
      .collection("feedback")
      .where("status", "==", "approved")
      .select(
        "projectId",
        "projectTitle",
        "clientName",
        "clientCompany",
        "rating",
        "comment",
        "status",
        "createdAt"
      );
    const snap = await getQueryWithIndexFallback(
      approvedBase.orderBy("createdAt", "desc").limit(maxDocs),
      approvedBase.limit(Math.max(maxDocs, 150))
    );
    const feedback = snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FeedbackItem, "id">),
      }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, maxDocs);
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

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const projectId = String(body.projectId || "").trim();
    const comment = String(body.comment || "").trim().slice(0, 2000);
    const clientName = String(body.clientName || user.displayName || "")
      .trim()
      .slice(0, 120);
    const clientCompany = String(body.clientCompany || "").trim().slice(0, 120);
    const ratingNum = clampRating(body.rating, 5);

    if (!comment || comment.length < 6) {
      return NextResponse.json(
        { error: "Please write a brief review (at least 6 characters)." },
        { status: 400 }
      );
    }

    let projectTitle = String(body.projectTitle || "").trim().slice(0, 160);
    if (projectId) {
      if (!isValidFirestoreId(projectId)) {
        return NextResponse.json({ error: "Invalid projectId." }, { status: 400 });
      }
      const projSnap = await db.collection("projects").doc(projectId).get();
      if (!projSnap.exists) {
        return NextResponse.json(
          { error: "Referenced project was not found." },
          { status: 404 }
        );
      }
      const projData = projSnap.data();
      if (user.role === "client" && projData?.published === false) {
        return NextResponse.json(
          { error: "Referenced project is unavailable." },
          { status: 403 }
        );
      }
      projectTitle = String(projData?.title || projectTitle);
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
    if (initialStatus === "approved") {
      invalidateShowcaseCache();
    }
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
