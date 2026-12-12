import { v2 as cloudinary } from "cloudinary";

function getCloudinaryCredentials() {
  let cloudName = (process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "").trim();
  let apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  let apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();
  const defaultFolder = (process.env.CLOUDINARY_FOLDER || "omniforge").trim();

  // Also support single CLOUDINARY_URL=cloudinary://api_key:api_secret@cloud_name
  const cloudinaryUrl = (process.env.CLOUDINARY_URL || "").trim();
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
      apiKey !== "your_cloudinary_api_key"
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

  const targetFolder = options?.folder
    ? `${defaultFolder}/${options.folder}`
    : defaultFolder;
  const resourceType = options?.resourceType || "auto";

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: targetFolder,
        resource_type: resourceType,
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
          width: result.width,
          height: result.height,
          duration: result.duration,
        });
      }
    );

    stream.end(buffer);
  });
}

export function createCloudinarySignature(folderSubpath = "uploads") {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary credentials are not configured.");
  }
  configureCloudinary();
  const { cloudName, apiKey, apiSecret, defaultFolder } =
    getCloudinaryCredentials();
  const timestamp = Math.round(Date.now() / 1000);
  const folder = `${defaultFolder}/${folderSubpath}`;
  const signature = cloudinary.utils.api_sign_request(
    { timestamp, folder },
    apiSecret
  );
  return {
    timestamp,
    signature,
    folder,
    cloudName,
    apiKey,
  };
}
