import { NextRequest, NextResponse } from "next/server";
import { createSignedPrivateDeliveryUrl } from "@/lib/cloudinary";
import { getAdminDb, normalizeEmail, requireRole } from "@/lib/firebase/admin";
import {
  buildCanonicalPrivateMediaPath,
  extractPrivatePublicIdFromUrl,
  isValidPrivatePublicId,
  verifyPrivateMediaUploadGrant,
  type PrivateMediaResourceType,
} from "@/lib/private-media";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import type {
  DeliverableSubmission,
  LeadItem,
  ProjectItem,
  ProjectMessageItem,
} from "@/types/domain";

const BLOCKED_MEDIA_CONTENT_TYPES = new Set([
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "application/javascript",
  "text/javascript",
]);

function recordReferencesMedia(
  urlCandidate: string | undefined,
  canonicalPath: string,
  publicId: string
): boolean {
  if (!urlCandidate) return false;
  const trimmed = urlCandidate.trim();
  if (trimmed === canonicalPath) return true;
  const extracted = extractPrivatePublicIdFromUrl(trimmed);
  return extracted === publicId;
}

async function isUserAuthorizedForPrivateAsset(params: {
  uid: string;
  email: string;
  role: "admin" | "member" | "client";
  publicId: string;
  resourceType: PrivateMediaResourceType;
  gu: string;
  ge: number;
  gs: string;
}): Promise<boolean> {
  if (params.role === "admin") {
    return true;
  }

  if (
    verifyPrivateMediaUploadGrant({
      uid: params.uid,
      publicId: params.publicId,
      gu: params.gu,
      ge: params.ge,
      gs: params.gs,
    })
  ) {
    return true;
  }

  const db = getAdminDb();
  if (!db) return false;

  const canonicalPath = buildCanonicalPrivateMediaPath(
    params.publicId,
    params.resourceType
  );

  // 1. Check project_messages references (indexed by canonical attachmentUrl)
  const msgSnap = await db
    .collection("project_messages")
    .where("attachmentUrl", "==", canonicalPath)
    .limit(10)
    .get();

  for (const docSnap of msgSnap.docs) {
    const msg = docSnap.data() as Partial<ProjectMessageItem>;
    if (params.role === "client") {
      if (
        normalizeEmail(String(msg.clientEmail || "")) === params.email &&
        msg.kind !== "system"
      ) {
        return true;
      }
    } else if (params.role === "member") {
      const targetCol = msg.targetType === "project" ? "projects" : "leads";
      if (msg.targetId) {
        const parentSnap = await db.collection(targetCol).doc(msg.targetId).get();
        if (parentSnap.exists) {
          const parent = parentSnap.data() as Partial<LeadItem & ProjectItem>;
          const liveMembers = Array.isArray(parent.assignedMemberEmails)
            ? parent.assignedMemberEmails.map(normalizeEmail)
            : [];
          if (liveMembers.includes(params.email)) {
            return true;
          }
        }
      }
    }
  }

  // 2. Check deliverables references scoped strictly to user's authorized documents
  if (params.role === "member") {
    const [assignedDeliv, submittedDeliv] = await Promise.all([
      db
        .collection("deliverables")
        .where("assignedMemberEmails", "array-contains", params.email)
        .limit(80)
        .get(),
      db
        .collection("deliverables")
        .where("submittedByEmail", "==", params.email)
        .limit(80)
        .get(),
    ]);
    for (const snap of [...assignedDeliv.docs, ...submittedDeliv.docs]) {
      const del = snap.data() as Partial<DeliverableSubmission>;
      const artifacts = Array.isArray(del.artifactUrls) ? del.artifactUrls : [];
      if (
        artifacts.some((a) =>
          recordReferencesMedia(a?.url, canonicalPath, params.publicId)
        )
      ) {
        return true;
      }
    }
  } else if (params.role === "client") {
    const clientDeliv = await db
      .collection("deliverables")
      .where("clientEmail", "==", params.email)
      .where("status", "==", "sent_to_client")
      .limit(80)
      .get();
    for (const snap of clientDeliv.docs) {
      const del = snap.data() as Partial<DeliverableSubmission>;
      const artifacts = Array.isArray(del.artifactUrls) ? del.artifactUrls : [];
      if (
        artifacts.some((a) =>
          recordReferencesMedia(a?.url, canonicalPath, params.publicId)
        )
      ) {
        return true;
      }
    }
  }

  return false;
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const rl = await checkRateLimit({
    bucket: "private-media-fetch",
    identifier: user.uid,
    limit: 120,
    windowMs: 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const search = req.nextUrl.searchParams;
  const publicId = (search.get("publicId") || "").trim();
  const rawRt = (search.get("rt") || "image").trim();
  const rt: PrivateMediaResourceType =
    rawRt === "video" || rawRt === "raw" ? rawRt : "image";

  if (!isValidPrivatePublicId(publicId)) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Invalid private media reference." }, { status: 400 }),
      startedAt,
      reqId
    );
  }

  try {
    const authorized = await isUserAuthorizedForPrivateAsset({
      uid: user.uid,
      email: user.email,
      role: user.role,
      publicId,
      resourceType: rt,
      gu: (search.get("gu") || "").trim(),
      ge: Number(search.get("ge") || 0),
      gs: (search.get("gs") || "").trim(),
    });

    if (!authorized) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Forbidden. You do not have permission to access this file." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    const signedUrl = createSignedPrivateDeliveryUrl(publicId, rt);
    const parsedSigned = new URL(signedUrl);
    if (
      parsedSigned.protocol !== "https:" ||
      parsedSigned.hostname !== "res.cloudinary.com"
    ) {
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Invalid media origin." }, { status: 500 }),
        startedAt,
        reqId
      );
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let upstream: Response;
    try {
      upstream = await fetch(signedUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!upstream.ok || !upstream.body) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Private attachment could not be retrieved." },
          { status: upstream.status === 404 ? 404 : 502 }
        ),
        startedAt,
        reqId
      );
    }

    const contentType = (
      upstream.headers.get("content-type") || "application/octet-stream"
    )
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (BLOCKED_MEDIA_CONTENT_TYPES.has(contentType)) {
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Unsafe media content type blocked." },
          { status: 403 }
        ),
        startedAt,
        reqId
      );
    }

    const res = new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "Content-Type": contentType || "application/octet-stream",
        "Cache-Control": "private, no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
        ...(rt === "raw" ? { "Content-Disposition": "attachment" } : {}),
      },
    });
    return attachObservabilityHeaders(res, startedAt, reqId);
  } catch (err) {
    return safeApiError(err, "Failed to stream private attachment.", {
      route: "/api/media/private:GET",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
