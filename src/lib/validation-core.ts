/**
 * Pure runtime-agnostic validation, SSRF, file-signature, and sanitization helpers.
 */

export function parseBoundedLimit(
  raw: string | null | undefined,
  defaultLimit: number,
  maxLimit = 100
): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) {
    return defaultLimit;
  }
  return Math.min(Math.max(Math.trunc(num), 1), maxLimit);
}

export function isValidFirestoreId(id: string | null | undefined): boolean {
  if (!id || typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") return false;
  if (/^__.*__$/.test(trimmed)) return false;
  if (trimmed.includes("/") || trimmed.includes("\\")) return false;
  if (trimmed.length > 256) return false;
  return true;
}

export function isValidEmailAddress(email: string | null | undefined): boolean {
  if (!email || typeof email !== "string") return false;
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254) return false;
  if (
    trimmed.includes("/") ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(trimmed)
  ) {
    return false;
  }
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function canonicalizeEmailForRateLimit(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIndex = clean.indexOf("@");
  if (atIndex === -1) return clean;
  let local = clean.slice(0, atIndex);
  const domain = clean.slice(atIndex + 1);
  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) {
    local = local.slice(0, plusIdx);
  }
  if (domain === "gmail.com" || domain === "googlemail.com") {
    local = local.replace(/\./g, "");
    return `${local}@gmail.com`;
  }
  return `${local}@${domain}`;
}

export function isPrivateOrReservedHostname(hostname: string): boolean {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !lower ||
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }
  if (lower === "::1" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function sanitizeHttpUrl(
  raw: string | null | undefined,
  options: { allowRelative?: boolean; blockPrivateHosts?: boolean } = {}
): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return "";
  }

  if (options.allowRelative && trimmed.startsWith("/")) {
    return trimmed;
  }

  const withScheme =
    /^https?:\/\//i.test(trimmed) || trimmed.includes("://") || /^[a-z]+:/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    if (parsed.username || parsed.password) {
      return "";
    }
    if (!parsed.hostname || /\s/.test(parsed.hostname)) {
      return "";
    }
    if (options.blockPrivateHosts && isPrivateOrReservedHostname(parsed.hostname)) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function sanitizeImageUrlList(
  rawList: unknown,
  options: { allowRelative?: boolean; maxItems?: number } = {}
): string[] {
  if (!Array.isArray(rawList)) return [];
  const maxItems = Math.max(1, options.maxItems ?? 15);
  const seen = new Set<string>();
  const clean: string[] = [];

  for (const item of rawList) {
    if (clean.length >= maxItems) break;
    const normalized = sanitizeHttpUrl(String(item || ""), {
      allowRelative: options.allowRelative,
    });
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      clean.push(normalized);
    }
  }
  return clean;
}

export function collectServiceImages(service: {
  mediaUrl?: string;
  mediaType?: "image" | "video";
  images?: string[];
}): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  if (service.mediaType !== "video" && service.mediaUrl?.trim()) {
    const primary = service.mediaUrl.trim();
    seen.add(primary);
    result.push(primary);
  }

  if (Array.isArray(service.images)) {
    for (const raw of service.images) {
      const trimmed = String(raw || "").trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }

  return result;
}

export function clampString(raw: unknown, maxLength: number): string {
  return String(raw || "").trim().slice(0, maxLength);
}

export function parseStrictOrder(raw: unknown, fallback = 10): number {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return fallback;
  }
  if (Array.isArray(raw)) return fallback;
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.trunc(num);
}

export function clampRating(raw: unknown, fallback = 5): number {
  if (raw === null || raw === undefined || raw === "" || typeof raw === "boolean") {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(5, Math.max(1, Math.round(num)));
}

export function stripHeaderControlChars(value: string): string {
  return value.replace(/[\x00-\x1f\x7f"]+/g, " ").trim();
}

export function scrubSensitiveText(input: string, maxLen = 300): string {
  return String(input || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(
      /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g,
      "[REDACTED_JWT]"
    )
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "[REDACTED_AUTH]")
    .replace(/-----BEGIN[^-]+-----[\s\S]*?-----END[^-]+-----/g, "[REDACTED_KEY]")
    .slice(0, maxLen);
}

export type VerifiedUploadKind = "image" | "video" | "raw";

const ALLOWED_IMAGE_EXT_MIMES: Record<string, string[]> = {
  jpg: ["image/jpeg"],
  jpeg: ["image/jpeg"],
  png: ["image/png"],
  webp: ["image/webp"],
  gif: ["image/gif"],
  avif: ["image/avif"],
};

const ALLOWED_VIDEO_EXT_MIMES: Record<string, string[]> = {
  mp4: ["video/mp4"],
  webm: ["video/webm"],
  mov: ["video/quicktime", "video/mp4"],
};

const ALLOWED_MODEL_EXTS = new Set(["glb", "gltf", "obj", "usdz", "fbx"]);

function hasValidMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length < 4) return false;
  switch (ext) {
    case "jpg":
    case "jpeg":
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case "png":
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case "gif": {
      const sig = buffer.subarray(0, 6).toString("ascii");
      return sig === "GIF87a" || sig === "GIF89a";
    }
    case "webp":
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
        buffer.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "avif":
    case "mp4":
    case "mov":
      return buffer.length >= 8 && buffer.subarray(4, 8).toString("ascii") === "ftyp";
    case "webm":
      return (
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    case "glb":
      return buffer.subarray(0, 4).toString("ascii") === "glTF";
    case "gltf": {
      const head = buffer.subarray(0, 128).toString("utf8").trimStart();
      if (!head.startsWith("{")) return false;
      const sample = buffer.subarray(0, 4096).toString("utf8").toLowerCase();
      return !sample.includes("<script") && !sample.includes("<!doctype");
    }
    case "usdz":
      return buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b;
    case "fbx": {
      const sig = buffer.subarray(0, 20).toString("ascii");
      const textHead = buffer.subarray(0, 512).toString("utf8").toLowerCase();
      if (
        textHead.includes("<script") ||
        textHead.includes("<!doctype") ||
        textHead.includes("<html")
      ) {
        return false;
      }
      return (
        sig.startsWith("Kaydara FBX Binary") ||
        buffer.subarray(0, 128).toString("utf8").includes(";")
      );
    }
    case "obj": {
      const head = buffer.subarray(0, 2048).toString("utf8").toLowerCase();
      const firstTwo = buffer.subarray(0, 2).toString("ascii");
      if (firstTwo === "MZ" || firstTwo === "#!") return false;
      if (buffer[0] === 0x7f && buffer.subarray(1, 4).toString("ascii") === "ELF") {
        return false;
      }
      return (
        !head.includes("<script") &&
        !head.includes("<!doctype") &&
        !head.includes("<html") &&
        !head.includes("<?php") &&
        !head.includes("<svg")
      );
    }
    default:
      return true;
  }
}

export function validateUploadedMediaFile(opts: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
  allowModels: boolean;
}):
  | { ok: true; resourceType: VerifiedUploadKind; ext: string }
  | { ok: false; error: string } {
  const cleanName = opts.fileName.trim().toLowerCase();
  const ext = cleanName.includes(".") ? cleanName.split(".").pop() || "" : "";
  const mime = (opts.mimeType || "").trim().toLowerCase();

  if (ext in ALLOWED_IMAGE_EXT_MIMES) {
    const allowedMimes = ALLOWED_IMAGE_EXT_MIMES[ext];
    if (mime && !allowedMimes.includes(mime)) {
      return { ok: false, error: `Invalid MIME type for .${ext} image.` };
    }
    if (!hasValidMagicBytes(opts.buffer, ext)) {
      return { ok: false, error: `File signature does not match .${ext} format.` };
    }
    return { ok: true, resourceType: "image", ext };
  }

  if (ext in ALLOWED_VIDEO_EXT_MIMES) {
    const allowedMimes = ALLOWED_VIDEO_EXT_MIMES[ext];
    if (mime && !allowedMimes.includes(mime)) {
      return { ok: false, error: `Invalid MIME type for .${ext} video.` };
    }
    if (!hasValidMagicBytes(opts.buffer, ext)) {
      return { ok: false, error: `File signature does not match .${ext} format.` };
    }
    return { ok: true, resourceType: "video", ext };
  }

  if (opts.allowModels && ALLOWED_MODEL_EXTS.has(ext)) {
    if (mime === "text/html" || mime === "image/svg+xml" || mime.includes("javascript")) {
      return { ok: false, error: "Unsafe MIME type rejected." };
    }
    if (!hasValidMagicBytes(opts.buffer, ext)) {
      return { ok: false, error: `Invalid 3D model file header for .${ext}.` };
    }
    return { ok: true, resourceType: "raw", ext };
  }

  return {
    ok: false,
    error: opts.allowModels
      ? "Unsupported file type. Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV, GLB, GLTF, OBJ, USDZ, FBX."
      : "Unsupported file type. Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, MOV.",
  };
}
