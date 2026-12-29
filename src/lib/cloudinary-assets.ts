import {
  extractPrivatePublicIdFromUrl,
  PRIVATE_MEDIA_ROUTE_PREFIX,
  type PrivateMediaResourceType,
} from "./private-media.ts";

export interface ExtractedCloudinaryAssetRef {
  publicId: string;
  resourceType: PrivateMediaResourceType;
  deliveryType: "upload" | "authenticated";
}

export interface CloudinaryInventoryItem {
  publicId: string;
  resourceType: PrivateMediaResourceType;
  deliveryType: "upload" | "authenticated";
  createdAt?: string;
  bytes?: number;
}

const TRANSFORMATION_SEGMENT_RE =
  /^(?:[a-z]{1,4}_[^/]+(?:,[a-z]{1,4}_[^/]+)*|t_[^/]+)$/i;

/**
 * Checks whether a Cloudinary `public_id` belongs inside the configured root folder prefix.
 */
export function isWithinAssetPrefix(publicId: string, rootPrefix: string): boolean {
  const cleanRoot = rootPrefix.replace(/^\/+|\/+$/g, "").trim();
  const cleanId = publicId.trim();
  if (!cleanRoot || !cleanId) return false;
  if (cleanId.includes("..") || cleanId.includes("\\") || cleanId.startsWith("/")) {
    return false;
  }
  return cleanId.startsWith(`${cleanRoot}/`);
}

/**
 * Extracts a Cloudinary `public_id`, `resourceType`, and `deliveryType` from either:
 * - Signed proxy path: `/api/media/private?publicId=...&rt=...`
 * - Direct Cloudinary CDN URL: `https://res.cloudinary.com/<cloud>/(image|video|raw)/(upload|authenticated)/...`
 */
export function extractCloudinaryAssetRef(
  rawUrl: string | null | undefined
): ExtractedCloudinaryAssetRef | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  if (trimmed.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)) {
    const publicId = extractPrivatePublicIdFromUrl(trimmed);
    if (!publicId) return null;
    try {
      const parsed = new URL(trimmed, "https://omniforge.local");
      const rawRt = (parsed.searchParams.get("rt") || "").trim();
      const resourceType: PrivateMediaResourceType =
        rawRt === "video" || rawRt === "raw" ? rawRt : "image";
      return {
        publicId,
        resourceType,
        deliveryType: "authenticated",
      };
    } catch {
      return null;
    }
  }

  if (!trimmed.includes("res.cloudinary.com/")) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (
    parsed.hostname !== "res.cloudinary.com" &&
    !parsed.hostname.endsWith(".res.cloudinary.com")
  ) {
    return null;
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  // Expect at least: [cloudName, resourceType, deliveryType, ...assetParts]
  if (segments.length < 4) return null;

  const rawRt = segments[1];
  const rawDelivery = segments[2];
  if (rawRt !== "image" && rawRt !== "video" && rawRt !== "raw") return null;
  if (rawDelivery !== "upload" && rawDelivery !== "authenticated") return null;

  const remainder = segments.slice(3);
  if (remainder.length === 0) return null;

  let startIdx = 0;
  // Optional delivery signature token s--xxxx--
  if (startIdx < remainder.length && /^s--[^/]+--$/i.test(remainder[startIdx])) {
    startIdx += 1;
  }

  // If a Cloudinary version segment `v1234567890` exists, the asset path begins immediately after it.
  const versionOffset = remainder.findIndex(
    (seg, idx) => idx >= startIdx && /^v\d{6,}$/.test(seg)
  );
  if (versionOffset !== -1) {
    startIdx = versionOffset + 1;
  } else {
    while (
      startIdx < remainder.length - 1 &&
      (remainder[startIdx].includes(",") ||
        TRANSFORMATION_SEGMENT_RE.test(remainder[startIdx]))
    ) {
      startIdx += 1;
    }
  }

  const assetSegments = remainder.slice(startIdx);
  if (assetSegments.length === 0) return null;

  let joined: string;
  try {
    joined = assetSegments.map((seg) => decodeURIComponent(seg)).join("/");
  } catch {
    joined = assetSegments.join("/");
  }

  if (!joined || joined.includes("..") || joined.includes("\\")) {
    return null;
  }

  // In Cloudinary, image/video public_ids exclude the delivery extension,
  // whereas `raw` resources preserve their extension as part of public_id.
  const publicId =
    rawRt === "raw" ? joined : joined.replace(/\.[a-z0-9]{1,8}$/i, "");
  if (!publicId) return null;

  return {
    publicId,
    resourceType: rawRt,
    deliveryType: rawDelivery,
  };
}

/**
 * Recursively collects every explicit `*PublicId` / `*PublicIds` field and every
 * embedded Cloudinary asset URL across an arbitrary Firestore document into `out`.
 */
export function collectActivePublicIdsFromRecord(
  value: unknown,
  out: Set<string>,
  depth = 0
): void {
  if (value === null || value === undefined || depth > 10) return;

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (
      trimmed.includes("res.cloudinary.com/") ||
      trimmed.startsWith(`${PRIVATE_MEDIA_ROUTE_PREFIX}?`)
    ) {
      const ref = extractCloudinaryAssetRef(trimmed);
      if (ref?.publicId) {
        out.add(ref.publicId);
      }
    }
    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      collectActivePublicIdsFromRecord(item, out, depth + 1);
    }
    return;
  }

  if (typeof value === "object") {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (
        (key === "publicId" || key.endsWith("PublicId")) &&
        typeof val === "string" &&
        val.trim()
      ) {
        out.add(val.trim());
        continue;
      }
      if (
        (key === "publicIds" || key.endsWith("PublicIds")) &&
        Array.isArray(val)
      ) {
        for (const pid of val) {
          if (typeof pid === "string" && pid.trim()) {
            out.add(pid.trim());
          }
        }
        continue;
      }
      collectActivePublicIdsFromRecord(val, out, depth + 1);
    }
  }
}

/**
 * Builds an ordered, deduplicated list of Cloudinary public_ids matching a URL array,
 * preferring explicitly tracked upload public_ids and falling back to URL extraction.
 */
export function buildPublicIdListForUrls(
  urls: string[],
  trackedMap?: Record<string, string>
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawUrl of urls) {
    const url = String(rawUrl || "").trim();
    if (!url) continue;
    const pid =
      trackedMap?.[url]?.trim() ||
      extractCloudinaryAssetRef(url)?.publicId ||
      "";
    if (pid && !seen.has(pid)) {
      seen.add(pid);
      out.push(pid);
    }
  }
  return out;
}

/**
 * Resolves a safe Cloudinary `public_id` for DB persistence from an explicit value
 * or by parsing the Cloudinary / private media URL.
 */
export function resolveStoredPublicId(
  explicitPublicId: unknown,
  url: string | null | undefined
): string | undefined {
  const raw = typeof explicitPublicId === "string" ? explicitPublicId.trim().slice(0, 240) : "";
  if (raw && !raw.includes("..") && !raw.includes("\\") && !raw.startsWith("/")) {
    return raw;
  }
  return extractCloudinaryAssetRef(url)?.publicId || undefined;
}

/**
 * Checks whether an asset's creation timestamp is still inside the grace period
 * (or unparseable, failing closed so uncertain assets are never deleted).
 */
export function isAssetWithinGracePeriod(
  createdAtIso: string | undefined,
  graceHours: number,
  nowMs = Date.now()
): boolean {
  if (!createdAtIso) return true;
  const parsedMs = Date.parse(createdAtIso);
  if (!Number.isFinite(parsedMs)) return true;
  const safeGraceHours = Math.max(24, Math.min(168, Number(graceHours) || 36));
  const cutoffMs = nowMs - safeGraceHours * 60 * 60 * 1000;
  return parsedMs > cutoffMs;
}

/**
 * Diffs a Cloudinary inventory listing against the active Firestore public_id Set,
 * enforcing folder prefix isolation and the grace window.
 */
export function partitionOrphanCandidates<T extends CloudinaryInventoryItem>(params: {
  inventory: T[];
  activePublicIds: Set<string>;
  rootPrefix: string;
  graceHours: number;
  nowMs?: number;
}): {
  orphans: T[];
  protectedByActive: number;
  protectedByGrace: number;
  skippedOutsidePrefix: number;
} {
  const { inventory, activePublicIds, rootPrefix, graceHours, nowMs = Date.now() } = params;
  const orphans: T[] = [];
  let protectedByActive = 0;
  let protectedByGrace = 0;
  let skippedOutsidePrefix = 0;

  for (const asset of inventory) {
    if (!isWithinAssetPrefix(asset.publicId, rootPrefix)) {
      skippedOutsidePrefix += 1;
      continue;
    }
    if (activePublicIds.has(asset.publicId)) {
      protectedByActive += 1;
      continue;
    }
    if (isAssetWithinGracePeriod(asset.createdAt, graceHours, nowMs)) {
      protectedByGrace += 1;
      continue;
    }
    orphans.push(asset);
  }

  return {
    orphans,
    protectedByActive,
    protectedByGrace,
    skippedOutsidePrefix,
  };
}
