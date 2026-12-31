import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/firebase/admin";
import { isCloudinaryConfigured, uploadBufferToCloudinary } from "@/lib/cloudinary";
import {
  buildPrivateMediaPreviewPath,
  createMediaRollbackGrant,
  createPrivateMediaUploadGrant,
  isPrivateMediaFolder,
} from "@/lib/private-media";
import { buildBackpressureResponse, checkRateLimit } from "@/lib/rate-limit";
import {
  BackpressureOverloadError,
  withBackpressureLimit,
} from "@/lib/resilience";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import { validateUploadedMediaFile } from "@/lib/validation";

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
    bucket: "upload_user",
    identifier: user.uid,
    limit: 25,
    windowMs: 10 * 60 * 1000,
  });
  if (!rateLimit.allowed) return rateLimit.response;

  if (!isCloudinaryConfigured()) {
    return NextResponse.json(
      { error: "Media upload service is not configured." },
      { status: 503 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data request body." },
      { status: 400 }
    );
  }

  try {
    const file = formData.get("file");
    const requestedFolder = String(formData.get("folder") || "projects")
      .replace(/[^a-zA-Z0-9_-]/g, "")
      .trim();
    const folder = ALLOWED_FOLDERS.has(requestedFolder) ? requestedFolder : "uploads";

    if (user.role === "client" && folder !== "messages") {
      return NextResponse.json(
        { error: "Clients may only upload attachments inside project messages." },
        { status: 403 }
      );
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file uploaded." }, { status: 400 });
    }

    const maxBytes = user.role === "client" ? 25 * 1024 * 1024 : 60 * 1024 * 1024;
    if (file.size <= 0 || file.size > maxBytes) {
      return NextResponse.json(
        {
          error: `File size must be between 1 byte and ${Math.round(
            maxBytes / (1024 * 1024)
          )} MB.`,
        },
        { status: 413 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const verification = validateUploadedMediaFile({
      buffer,
      fileName: file.name,
      mimeType: file.type,
      allowModels: user.role === "admin" || user.role === "member",
    });

    if (!verification.ok) {
      return NextResponse.json({ error: verification.error }, { status: 400 });
    }

    const result = await withBackpressureLimit("cloudinary-upload", 6, () =>
      uploadBufferToCloudinary(buffer, {
        folder,
        resourceType: verification.resourceType,
      })
    );

    const responseUrl =
      result.deliveryType === "authenticated" || isPrivateMediaFolder(folder)
        ? buildPrivateMediaPreviewPath(
            result.publicId,
            result.resourceType,
            createPrivateMediaUploadGrant({
              uid: user.uid,
              folder: result.publicId.split("/").slice(0, 2).join("/"),
            })
          )
        : result.url;

    const rollbackGrant = createMediaRollbackGrant({
      uid: user.uid,
      folder: result.publicId.split("/").slice(0, 2).join("/"),
    });

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        url: responseUrl,
        publicId: result.publicId,
        resourceType: result.resourceType,
        deliveryType: result.deliveryType,
        rollbackGrant,
      }),
      startedAtMs,
      requestId
    );
  } catch (err) {
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(
        buildBackpressureResponse(err),
        startedAtMs,
        requestId
      );
    }
    return safeApiError(err, "Media upload failed.", {
      route: "/api/upload",
      req,
      requestId,
      actorUid: user.uid,
    });
  }
}
