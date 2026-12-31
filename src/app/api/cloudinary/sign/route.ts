import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { createCloudinarySignature, isCloudinaryConfigured } from "@/lib/cloudinary";
import {
  createMediaRollbackGrant,
  createPrivateMediaUploadGrant,
} from "@/lib/private-media";
import { checkRateLimit } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

const ALLOWED_FOLDERS = new Set([
  "projects",
  "services",
  "products",
  "products-3d",
  "deliverables",
  "messages",
  "hero",
  "logos",
  "social-icons",
  "payment-qr",
  "team",
  "updates",
  "uploads",
  "misc",
]);

export async function POST(req: NextRequest) {
  const startedAtMs = Date.now();
  const requestId = getRequestId(req);

  const authResult = await requireRole(req, ["admin", "member", "client"]);
  if (authResult.errorResponse) return authResult.errorResponse;
  const { user } = authResult;

  const rateLimit = await checkRateLimit({
    bucket: "cloudinary_sign_user",
    identifier: user.uid,
    limit: 30,
    windowMs: 10 * 60 * 1000,
  });
  if (!rateLimit.allowed) return rateLimit.response;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Media storage is not configured." },
      { status: 503 }
    );
  }

  const parsed = await parseJsonObject(req, 16 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;

  try {
    const body = parsed.data;
    const requestedFolder = String(body.folder || "projects")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .trim();
    const folder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : "uploads";
    const requestedKind = body.uploadKind === "model3d" ? "model3d" : "media";

    if (user.role === "client") {
      if (folder !== "messages") {
        return NextResponse.json(
          { error: "Clients may only upload attachments inside project messages." },
          { status: 403 }
        );
      }
      if (requestedKind === "model3d") {
        return NextResponse.json(
          { error: "3D model uploads are restricted to studio staff." },
          { status: 403 }
        );
      }
    }

    const signed = createCloudinarySignature(folder, requestedKind);
    const privateGrant =
      signed.deliveryType === "authenticated"
        ? createPrivateMediaUploadGrant({
            uid: user.uid,
            folder: signed.folder,
          })
        : undefined;
    const rollbackGrant = createMediaRollbackGrant({
      uid: user.uid,
      folder: signed.folder,
    });
    return attachObservabilityHeaders(
      NextResponse.json({
        ...signed,
        rollbackGrant,
        ...(privateGrant ? { privateGrant } : {}),
      }),
      startedAtMs,
      requestId
    );
  } catch (err) {
    return safeApiError(err, "Failed to authorize media upload.", {
      route: "/api/cloudinary/sign",
      req,
      requestId,
      actorUid: user.uid,
    });
  }
}
