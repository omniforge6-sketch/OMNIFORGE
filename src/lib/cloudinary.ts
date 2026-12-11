import { v2 as cloudinary } from "cloudinary";

const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "";
const apiKey = process.env.CLOUDINARY_API_KEY || "";
const apiSecret = process.env.CLOUDINARY_API_SECRET || "";
const defaultFolder = process.env.CLOUDINARY_FOLDER || "omniforge";

export function isCloudinaryConfigured(): boolean {
  return Boolean(
    cloudName &&
      apiKey &&
      apiSecret &&
      cloudName !== "your_cloudinary_cloud_name" &&
      apiKey !== "your_cloudinary_api_key"
  );
}

function configureCloudinary() {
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
  resourceType: "image" | "video";
  width?: number;
  height?: number;
  duration?: number;
}

export async function uploadBufferToCloudinary(
  buffer: Buffer,
  options?: {
    folder?: string;
    resourceType?: "image" | "video" | "auto";
  }
): Promise<CloudinaryUploadResult> {
  if (!isCloudinaryConfigured()) {
    throw new Error("Cloudinary credentials are not configured in .env.local.");
  }

  configureCloudinary();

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
        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          resourceType: result.resource_type === "video" ? "video" : "image",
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
    throw new Error("Cloudinary credentials are not configured in .env.local.");
  }
  configureCloudinary();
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
