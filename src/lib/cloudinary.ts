import { v2 as cloudinary } from "cloudinary";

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

    stream.on("error", (err) => reject(err));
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
  const safeSubfolder =
    folderSubpath.replace(/[^a-zA-Z0-9_-]/g, "").trim() || "uploads";
  const folder = `${defaultFolder}/${safeSubfolder}`;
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
