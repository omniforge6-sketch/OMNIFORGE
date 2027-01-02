import { v2 as cloudinary } from "cloudinary";
import {
  isWithinAssetPrefix,
  type CloudinaryInventoryItem,
} from "@/lib/cloudinary-assets";
import {
  isPrivateMediaFolder,
  type PrivateMediaResourceType,
} from "@/lib/private-media";

function cleanEnv(raw?: string): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

function getCloudinaryCredentials() {
  let cloudName = cleanEnv(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME);
  let apiKey = cleanEnv(process.env.CLOUDINARY_API_KEY);
  let apiSecret = cleanEnv(process.env.CLOUDINARY_API_SECRET);
  const defaultFolder = (cleanEnv(process.env.CLOUDINARY_FOLDER) || "omniforge").replace(
    /^\/+|\/+$/g,
    ""
  );

  // Also support single CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name
  const cloudinaryUrl = cleanEnv(process.env.CLOUDINARY_URL);
  if (cloudinaryUrl.startsWith("cloudinary://")) {
    try {
      const parsed = new URL(cloudinaryUrl);
      if (!apiKey && parsed.username) apiKey = decodeURIComponent(parsed.username);
      if (!apiSecret && parsed.password) apiSecret = decodeURIComponent(parsed.password);
      if (!cloudName && parsed.hostname) cloudName = parsed.hostname;
    } catch {
      // Ignore malformed CLOUDINARY_URL
    }
  }

  return { cloudName, apiKey, apiSecret, defaultFolder };
}

export function getCloudinaryRootFolder(): string {
  return getCloudinaryCredentials().defaultFolder || "omniforge";
}

export function isCloudinaryConfigured(): boolean {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  return Boolean(
    cloudName &&
      apiKey &&
      apiSecret &&
      cloudName !== "your_cloudinary_cloud_name" &&
      apiKey !== "your_cloudinary_api_key" &&
      apiSecret !== "your_cloudinary_api_secret"
  );
}

function configureCloudinary() {
  const { cloudName, apiKey, apiSecret } = getCloudinaryCredentials();
  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  resourceType: "image" | "video" | "raw";
  deliveryType: "upload" | "authenticated";
  width?: number;
  height?: number;
  duration?: number;
}

export async function uploadBufferToCloudinary(
  buffer: Buffer,
  options?: {
    folder?: string;
    resourceType?: "image" | "video" | "raw" | "auto";
  }
): Promise<CloudinaryUploadResult> {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary credentials are not configured.");
  }

  configureCloudinary();
  const { defaultFolder } = getCloudinaryCredentials();

  const safeSubfolder = (options?.folder || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .trim();
  const targetFolder = safeSubfolder
    ? `${defaultFolder}/${safeSubfolder}`
    : defaultFolder;
  const resourceType = options?.resourceType || "auto";
  const deliveryType: "upload" | "authenticated" = isPrivateMediaFolder(safeSubfolder)
    ? "authenticated"
    : "upload";

  const allowedFormats =
    resourceType === "raw"
      ? SIGNED_MODEL_ALLOWED_FORMATS.split(",")
      : SIGNED_MEDIA_ALLOWED_FORMATS.split(",");

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: targetFolder,
        resource_type: resourceType,
        type: deliveryType,
        allowed_formats: allowedFormats,
        timeout: 30000,
      },
      (error, result) => {
        if (error || !result) {
          reject(error || new Error("Cloudinary upload failed."));
          return;
        }
        const mappedType: "image" | "video" | "raw" =
          result.resource_type === "video"
            ? "video"
            : result.resource_type === "raw"
              ? "raw"
              : "image";
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: mappedType,
          deliveryType,
          width: result.width,
          height: result.height,
          duration: result.duration,
        });
      }
    );

    stream.on("error", (err) => reject(err));
    stream.end(buffer);
  });
}

const SIGNED_MEDIA_ALLOWED_FORMATS =
  "jpg,jpeg,png,webp,gif,avif,mp4,webm,mov";
const SIGNED_MODEL_ALLOWED_FORMATS = "glb,gltf,obj,usdz,fbx";

export function createCloudinarySignature(
  folderSubpath = "uploads",
  uploadKind: "media" | "model3d" = "media"
) {
  if (!isCloudinaryConfigured()) {
    throw new Error("Media storage is not configured.");
  }
  configureCloudinary();
  const { cloudName, apiKey, apiSecret, defaultFolder } =
    getCloudinaryCredentials();
  const timestamp = Math.round(Date.now() / 1000);
  const safeSubfolder =
    folderSubpath.replace(/[^a-zA-Z0-9_-]/g, "").trim() || "uploads";
  const folder = `${defaultFolder}/${safeSubfolder}`;
  const allowedFormats =
    uploadKind === "model3d"
      ? SIGNED_MODEL_ALLOWED_FORMATS
      : SIGNED_MEDIA_ALLOWED_FORMATS;
  const deliveryType: "upload" | "authenticated" = isPrivateMediaFolder(safeSubfolder)
    ? "authenticated"
    : "upload";
  const paramsToSign: Record<string, string | number> = {
    allowed_formats: allowedFormats,
    folder,
    timestamp,
    ...(deliveryType === "authenticated" ? { type: "authenticated" } : {}),
  };
  const signature = cloudinary.utils.api_sign_request(paramsToSign, apiSecret);
  return {
    timestamp,
    signature,
    folder,
    allowedFormats,
    deliveryType,
    cloudName,
    apiKey,
  };
}

export function createSignedPrivateDeliveryUrl(
  publicId: string,
  resourceType: PrivateMediaResourceType
): string {
  if (!isCloudinaryConfigured()) {
    throw new Error("Media storage is not configured.");
  }
  configureCloudinary();
  return cloudinary.url(publicId, {
    resource_type: resourceType,
    type: "authenticated",
    sign_url: true,
    secure: true,
  });
}

export async function getCloudinaryResourceInfo(params: {
  publicId: string;
  resourceType?: "image" | "video" | "raw";
  deliveryType?: "upload" | "authenticated";
}): Promise<{ publicId: string; createdAt?: string } | null> {
  if (!isCloudinaryConfigured()) return null;
  configureCloudinary();
  const resourceType = params.resourceType || "image";
  const deliveryType = params.deliveryType || "upload";

  try {
    const res = await cloudinary.api.resource(params.publicId, {
      resource_type: resourceType,
      type: deliveryType,
    });
    if (!res?.public_id) return null;
    return {
      publicId: String(res.public_id),
      createdAt: res.created_at ? String(res.created_at) : undefined,
    };
  } catch (err) {
    const status = (err as { http_code?: number; error?: { http_code?: number } })?.http_code ??
      (err as { error?: { http_code?: number } })?.error?.http_code;
    if (status === 404) return null;
    throw err;
  }
}

export async function listCloudinaryResourcesPage(params: {
  prefix: string;
  resourceType: "image" | "video" | "raw";
  deliveryType: "upload" | "authenticated";
  nextCursor?: string;
  maxResults?: number;
}): Promise<{ resources: CloudinaryInventoryItem[]; nextCursor?: string }> {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary credentials are not configured.");
  }
  configureCloudinary();

  const res = await cloudinary.api.resources({
    resource_type: params.resourceType,
    type: params.deliveryType,
    prefix: params.prefix,
    max_results: Math.min(500, Math.max(1, params.maxResults ?? 500)),
    ...(params.nextCursor ? { next_cursor: params.nextCursor } : {}),
  });

  const rawList = Array.isArray(res?.resources) ? res.resources : [];
  const resources: CloudinaryInventoryItem[] = rawList
    .filter((entry: unknown) => Boolean(entry && typeof entry === "object"))
    .map((entry: Record<string, unknown>) => ({
      publicId: String(entry.public_id || ""),
      resourceType: params.resourceType,
      deliveryType: params.deliveryType,
      createdAt: entry.created_at ? String(entry.created_at) : undefined,
      bytes: typeof entry.bytes === "number" ? entry.bytes : undefined,
    }))
    .filter((item: CloudinaryInventoryItem) => Boolean(item.publicId));

  return {
    resources,
    nextCursor: res?.next_cursor ? String(res.next_cursor) : undefined,
  };
}

export async function deleteCloudinaryResourcesBatch(params: {
  publicIds: string[];
  resourceType?: "image" | "video" | "raw";
  deliveryType?: "upload" | "authenticated";
}): Promise<{ deletedCount: number; errors: string[] }> {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary credentials are not configured.");
  }
  configureCloudinary();
  const rootFolder = getCloudinaryRootFolder();
  const resourceType = params.resourceType || "image";
  const deliveryType = params.deliveryType || "upload";

  const scoped = Array.from(
    new Set(
      params.publicIds
        .map((id) => id.trim())
        .filter((id) => isWithinAssetPrefix(id, rootFolder))
    )
  );

  let deletedCount = 0;
  const errors: string[] = [];

  for (let i = 0; i < scoped.length; i += 100) {
    const chunk = scoped.slice(i, i + 100);
    try {
      const res = await cloudinary.api.delete_resources(chunk, {
        resource_type: resourceType,
        type: deliveryType,
      });
      const deletedMap = (res?.deleted || {}) as Record<string, string>;
      for (const id of chunk) {
        const outcome = deletedMap[id];
        if (outcome === "deleted") {
          deletedCount += 1;
        }
      }
    } catch (err) {
      errors.push(
        err instanceof Error
          ? err.message
          : `Batch delete failed for ${resourceType}/${deliveryType}`
      );
    }
  }

  return { deletedCount, errors };
}
