import { v2 as cloudinary } from "cloudinary";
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

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: targetFolder,
        resource_type: resourceType,
        type: deliveryType,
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
