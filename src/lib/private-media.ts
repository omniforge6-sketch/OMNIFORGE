import crypto from "node:crypto";
import { getOtpPepperSecret } from "./auth-otp.ts";
import { timingSafeTokenEqual } from "./security-csrf.ts";

export const PRIVATE_MEDIA_ROUTE_PREFIX = "/api/media/private";
const PRIVATE_MEDIA_FOLDERS = new Set(["messages", "deliverables"]);

export type PrivateMediaResourceType = "image" | "video" | "raw";

export function isPrivateMediaFolder(folderSubpath?: string): boolean {
  const clean = String(folderSubpath || "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .trim()
    .toLowerCase();
  return PRIVATE_MEDIA_FOLDERS.has(clean);
}

export function isValidPrivatePublicId(
  publicId: string,
  rootFolder = process.env.CLOUDINARY_FOLDER || "omniforge"
): boolean {
  const cleanRoot = rootFolder.replace(/[^a-zA-Z0-9_-]/g, "").trim() || "omniforge";
  const trimmed = publicId.trim();
  if (!trimmed || trimmed.length > 320) return false;
  if (trimmed.includes("..") || trimmed.includes("\\") || trimmed.startsWith("/")) {
    return false;
  }
  const allowedPrefixes = [
    `${cleanRoot}/messages/`,
    `${cleanRoot}/deliverables/`,
  ];
  if (!allowedPrefixes.some((prefix) => trimmed.startsWith(prefix))) {
    return false;
  }
  return /^[a-zA-Z0-9_-]+\/(messages|deliverables)\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*$/.test(
    trimmed
  );
}

function getPrivateGrantKey(): string {
  return crypto
    .createHmac("sha256", getOtpPepperSecret())
    .update("omniforge-private-media-grant-v1")
    .digest("hex");
}

export function createPrivateMediaUploadGrant(params: {
  uid: string;
  folder: string;
  ttlMs?: number;
}): { gu: string; ge: number; gs: string } {
  const exp = Date.now() + (params.ttlMs ?? 15 * 60_000);
  const sig = crypto
    .createHmac("sha256", getPrivateGrantKey())
    .update(`${params.uid}:${params.folder}:${exp}`)
    .digest("base64url");
  return { gu: params.uid, ge: exp, gs: sig };
}

export function verifyPrivateMediaUploadGrant(params: {
  uid: string;
  publicId: string;
  gu: string;
  ge: number;
  gs: string;
}): boolean {
  if (!params.uid || !params.gu || !params.gs || !Number.isFinite(params.ge)) {
    return false;
  }
  if (params.gu !== params.uid || params.ge <= Date.now()) {
    return false;
  }
  const folder = params.publicId.split("/").slice(0, 2).join("/");
  if (!folder) return false;

  const expected = crypto
    .createHmac("sha256", getPrivateGrantKey())
    .update(`${params.gu}:${folder}:${params.ge}`)
    .digest("base64url");
  return timingSafeTokenEqual(params.gs, expected);
}

export function createMediaRollbackGrant(params: {
  uid: string;
  folder: string;
  ttlMs?: number;
}): { gu: string; ge: number; gs: string } {
  const exp = Date.now() + (params.ttlMs ?? 60 * 60_000);
  const sig = crypto
    .createHmac("sha256", getPrivateGrantKey())
    .update(`rollback:${params.uid}:${params.folder}:${exp}`)
    .digest("base64url");
  return { gu: params.uid, ge: exp, gs: sig };
}

export function verifyMediaRollbackGrant(params: {
  uid: string;
  publicId: string;
  gu: string;
  ge: number;
  gs: string;
}): boolean {
  if (!params.uid || !params.gu || !params.gs || !Number.isFinite(params.ge)) {
    return false;
  }
  if (params.gu !== params.uid || params.ge <= Date.now()) {
    return false;
  }
  const folder = params.publicId.split("/").slice(0, 2).join("/");
  if (!folder) return false;

  const expected = crypto
    .createHmac("sha256", getPrivateGrantKey())
    .update(`rollback:${params.gu}:${folder}:${params.ge}`)
    .digest("base64url");
  return timingSafeTokenEqual(params.gs, expected);
}

export function buildCanonicalPrivateMediaPath(
  publicId: string,
  resourceType: PrivateMediaResourceType
): string {
  const query = new URLSearchParams({
    publicId,
    rt: resourceType,
  });
  return `${PRIVATE_MEDIA_ROUTE_PREFIX}?${query.toString()}`;
}

export function buildPrivateMediaPreviewPath(
  publicId: string,
  resourceType: PrivateMediaResourceType,
  grant?: { gu: string; ge: number; gs: string }
): string {
  const query = new URLSearchParams({
    publicId,
    rt: resourceType,
  });
  if (grant?.gu && grant?.ge && grant?.gs) {
    query.set("gu", grant.gu);
    query.set("ge", String(grant.ge));
    query.set("gs", grant.gs);
  }
  return `${PRIVATE_MEDIA_ROUTE_PREFIX}?${query.toString()}`;
}

export function normalizeStoredMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed, "https://omniforge.local");
    const publicId = (parsed.searchParams.get("publicId") || "").trim();
    const rawRt = (parsed.searchParams.get("rt") || "").trim();
    const rt: PrivateMediaResourceType =
      rawRt === "video" || rawRt === "raw" ? rawRt : "image";
    if (!isValidPrivatePublicId(publicId)) {
      return "";
    }
    return buildCanonicalPrivateMediaPath(publicId, rt);
  } catch {
    return "";
  }
}

export function extractPrivatePublicIdFromUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)) return null;
  try {
    const parsed = new URL(trimmed, "https://omniforge.local");
    return (parsed.searchParams.get("publicId") || "").trim() || null;
  } catch {
    return null;
  }
}
