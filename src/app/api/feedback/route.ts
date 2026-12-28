import { NextRequest, NextResponse } from "next/server";
import {
  getAdminDb,
  getQueryWithIndexFallback,
  isFirebaseAdminConfigured,
  requireRole,
  verifyAuthFromRequest,
} from "@/lib/firebase/admin";
import { resolveFeatureFlags } from "@/lib/feature-flags";
import { getSiteSettings, invalidateShowcaseCache } from "@/lib/firestore-data";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampRating,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { FeedbackItem } from "@/types/domain";

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ feedback: [] }),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ feedback: [] }),
      startedAt,
      reqId
    );
  }

  const scope = req.nextUrl.searchParams.get("scope") || "approved";
  if (scope !== "approved" && scope !== "mine" && scope !== "all") {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid feedback scope." }, { status: 400 }),
      startedAt,
      reqId
    );
  }
  const maxDocs = parseBoundedLimit(req.nextUrl.searchParams.get("limit"), 40, 100);
  const rawCursor = String(req.nextUrl.searchParams.get("cursor") || "").trim();
  const cursor = isValidFirestoreId(rawCursor) ? rawCursor : "";

  try {
    if (scope === "all") {
      const user = await verifyAuthFromRequest(req);
      if (!user) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Authentication required." }, { status: 401 }),
          startedAt,
          reqId
        );
      }
      if (user.role !== "admin") {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Admin role required." }, { status: 403 }),
          startedAt,
          reqId
        );
      }
      let query = db
        .collection("feedback")
        .orderBy("createdAt", "desc")
        .limit(maxDocs);
      if (cursor) {
        const cursorSnap = await db.collection("feedback").doc(cursor).get();
        if (cursorSnap.exists) {
          query = db
            .collection("feedback")
            .orderBy("createdAt", "desc")
            .startAfter(cursorSnap)
            .limit(maxDocs);
        }
      }
      const snap = await query.get();
      const feedback = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<FeedbackItem, "id">),
      }));
      const nextCursor =
        feedback.length === maxDocs ? feedback[feedback.length - 1]?.id || null : null;
      return attachObservabilityHeaders(
        NextResponse.json({ feedback, nextCursor }),
        startedAt,
        reqId
      );
    }

    if (scope === "mine") {
      const user = await verifyAuthFromRequest(req);
      if (!user) {
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Authentication required." }, { status: 401 }),
          startedAt,
          reqId
        );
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
      return attachObservabilityHeaders(
        NextResponse.json({ feedback }),
        startedAt,
        reqId
      );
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
    return attachObservabilityHeaders(
      NextResponse.json({ feedback }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load feedback.", {
      route: "/api/feedback:GET",
      req,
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

  const [userRl, ipRl] = await Promise.all([
    checkRateLimit({
      bucket: "feedback-create-user",
      identifier: user.uid,
      limit: 10,
      windowMs: 15 * 60_000,
    }),
    checkRateLimit({
      bucket: "feedback-create-ip",
      identifier: getClientIp(req),
      limit: 20,
      windowMs: 15 * 60_000,
    }),
  ]);
  if (!userRl.allowed) return attachObservabilityHeaders(userRl.response, startedAt, reqId);
  if (!ipRl.allowed) return attachObservabilityHeaders(ipRl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const claim = await claimIdempotencyKey({
    scope: `feedback:create:${user.uid}`,
    key: readIdempotencyKey(req),
  });
  if (!claim.proceed) {
    return attachObservabilityHeaders(claim.replayResponse, startedAt, reqId);
  }
  const idemDocId = claim.docId;

  try {
    const projectId = String(body.projectId || "").trim();
    const comment = String(body.comment || "").trim().slice(0, 2000);
    const clientName = String(body.clientName || user.displayName || "")
      .trim()
      .slice(0, 120);
    const clientCompany = String(body.clientCompany || "").trim().slice(0, 120);
    const ratingNum = clampRating(body.rating, 5);

    if (!comment || comment.length < 6) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Please write a brief review (at least 6 characters)." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    let projectTitle = String(body.projectTitle || "").trim().slice(0, 160);
    if (projectId) {
      if (!isValidFirestoreId(projectId)) {
        await releaseIdempotencyKey(idemDocId);
        return attachObservabilityHeaders(
          NextResponse.json({ error: "Invalid projectId." }, { status: 400 }),
          startedAt,
          reqId
        );
      }
      const projSnap = await db.collection("projects").doc(projectId).get();
      if (!projSnap.exists) {
        await releaseIdempotencyKey(idemDocId);
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Referenced project was not found." },
            { status: 404 }
          ),
          startedAt,
          reqId
        );
      }
      const projData = projSnap.data();
      if (user.role !== "admin" && projData?.published === false) {
        await releaseIdempotencyKey(idemDocId);
        return attachObservabilityHeaders(
          NextResponse.json(
            { error: "Referenced project is unavailable." },
            { status: 403 }
          ),
          startedAt,
          reqId
        );
      }
      projectTitle = String(projData?.title || projectTitle).slice(0, 160);
    }

    const settings = await getSiteSettings();
    const flags = resolveFeatureFlags(settings.featureFlags);
    if (!flags.enableClientFeedbackSubmission && user.role !== "admin") {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Client feedback submissions are temporarily paused." },
          { status: 503 }
        ),
        startedAt,
        reqId
      );
    }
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
    const responseBody = {
      ok: true,
      feedback: item,
      requiresModeration: initialStatus === "pending",
    };
    await completeIdempotencyKey(idemDocId, 201, responseBody);
    return attachObservabilityHeaders(
      NextResponse.json(responseBody, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    return safeApiError(err, "Failed to submit feedback.", {
      route: "/api/feedback:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
