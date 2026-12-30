export interface LightboxImageItem {
  url: string;
  title?: string;
  caption?: string;
}

const IMAGE_EXT_REGEX = /\.(?:png|jpe?g|webp|gif|avif|bmp|svg)(?:[?#].*)?$/i;

/**
 * Detects whether a media URL points to a renderable raster/vector image.
 */
export function isImageMediaUrl(
  url?: string | null,
  explicitType?: string | null
): boolean {
  if (!url || typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (explicitType === "video") return false;
  if (explicitType === "image") return true;
  if (trimmed.includes("res.cloudinary.com") && trimmed.includes("/video/upload/")) {
    return false;
  }
  if (trimmed.includes("res.cloudinary.com") && trimmed.includes("/image/upload/")) {
    return true;
  }
  if (trimmed.startsWith("/api/media/private?")) {
    if (trimmed.includes("rt=video") || trimmed.includes("rt=raw")) return false;
    if (trimmed.includes("rt=image")) return true;
  }
  if (trimmed.startsWith("data:image/")) return true;
  return IMAGE_EXT_REGEX.test(trimmed);
}

/**
 * Applies non-cropping Cloudinary responsive transformations (`c_limit`) when
 * transforming display images, leaving non-Cloudinary URLs and SVGs untouched.
 */
export function getAutoResizedImageUrl(
  rawUrl: string,
  maxWidth: number = 1400,
  quality: "auto" | "best" = "auto"
): string {
  const url = (rawUrl || "").trim();
  if (!url) return "";

  if (
    !url.includes("res.cloudinary.com/") ||
    !url.includes("/image/upload/") ||
    /\.svg(?:[?#].*)?$/i.test(url)
  ) {
    return url;
  }

  const marker = "/image/upload/";
  const idx = url.indexOf(marker);
  if (idx === -1) return url;

  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length);
  const firstSegment = rest.split("/")[0] || "";

  // Preserve custom transforms already present on the asset URL
  if (/^(?:v\d+|[^/]+_[^/]+)$/.test(firstSegment) && !/^v\d+$/.test(firstSegment)) {
    return url;
  }

  const qToken = quality === "best" ? "q_auto:best" : "q_auto";
  const transform =
    maxWidth > 0 ? `f_auto,${qToken},c_limit,w_${maxWidth}` : `f_auto,${qToken}`;
  return `${prefix}${transform}/${rest}`;
}

/**
 * Generates responsive Cloudinary `srcSet` candidates so browsers automatically
 * select optimal WebP/AVIF bandwidth at each viewport width without cropping.
 */
export function getAutoResizedSrcSet(rawUrl: string): string | undefined {
  const url = (rawUrl || "").trim();
  if (
    !url ||
    !url.includes("res.cloudinary.com/") ||
    !url.includes("/image/upload/") ||
    /\.svg(?:[?#].*)?$/i.test(url)
  ) {
    return undefined;
  }

  const widths = [480, 800, 1200, 1600];
  const candidates = widths
    .map((w) => {
      const sized = getAutoResizedImageUrl(url, w);
      return sized ? `${sized} ${w}w` : "";
    })
    .filter(Boolean);

  return candidates.length > 0 ? candidates.join(", ") : undefined;
}
