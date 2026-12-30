"use client";

import { useEffect, useRef, useState } from "react";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { getAutoResizedImageUrl } from "@/lib/image-resize";

export function getMemberInitials(name: string): string {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "OF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface TeamAvatarProps {
  name: string;
  photoUrl?: string;
  caption?: string;
  mode?: "showcase" | "thumbnail" | "circle";
  className?: string;
  badgeTone?: "admin" | "lead" | "member";
}

const FALLBACK_GRADIENT: Record<"admin" | "lead" | "member", string> = {
  admin: "from-violet-600/35 via-indigo-900/50 to-[#11141a] text-violet-100",
  lead: "from-cyan-600/30 via-slate-900/60 to-[#11141a] text-cyan-100",
  member: "from-slate-700/45 via-[#171c26] to-[#11141a] text-slate-100",
};

/**
 * Displays a team member photo without cropping in showcase mode (with click-to-expand
 * lightbox) and safely falls back to a high-contrast monogram avatar if missing or broken.
 */
export function TeamAvatar({
  name,
  photoUrl,
  caption,
  mode = "showcase",
  className = "",
  badgeTone = "member",
}: TeamAvatarProps) {
  const trimmedUrl = String(photoUrl || "").trim();
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    setFailed(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) {
      setFailed(true);
    }
  }, [trimmedUrl]);

  const initials = getMemberInitials(name);
  const fallbackTone = FALLBACK_GRADIENT[badgeTone] || FALLBACK_GRADIENT.member;

  if (!trimmedUrl || failed) {
    return (
      <div
        role="img"
        aria-label={`${name || "Team member"} avatar`}
        className={`flex flex-col items-center justify-center bg-gradient-to-br ${fallbackTone} select-none ${
          mode === "circle"
            ? "rounded-full w-14 h-14 sm:w-16 sm:h-16 shrink-0"
            : mode === "thumbnail"
              ? "rounded-full w-10 h-10 shrink-0 border border-[var(--of-hairline)]"
              : "w-full h-full"
        } ${className}`}
      >
        <span
          className={`font-display font-bold tracking-wider ${
            mode === "circle"
              ? "text-sm sm:text-base"
              : mode === "thumbnail"
                ? "text-xs"
                : "text-3xl sm:text-4xl"
          }`}
        >
          {initials}
        </span>
      </div>
    );
  }

  if (mode === "circle") {
    const circleSrc = getAutoResizedImageUrl(trimmedUrl, 480, "best");
    const circleSrc2x = getAutoResizedImageUrl(trimmedUrl, 640, "best");
    const srcSet =
      circleSrc && circleSrc2x && circleSrc !== trimmedUrl
        ? `${circleSrc} 480w, ${circleSrc2x} 640w`
        : undefined;
    return (
      <div
        className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full overflow-hidden bg-[#06070A] shrink-0 flex items-center justify-center ${className}`}
      >
        <img
          ref={imgRef}
          src={circleSrc || trimmedUrl}
          srcSet={srcSet}
          sizes="(max-width: 640px) 56px, 64px"
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  if (mode === "thumbnail") {
    const thumbSrc = getAutoResizedImageUrl(trimmedUrl, 320, "best");
    return (
      <div
        className={`w-10 h-10 rounded-full overflow-hidden border border-[var(--of-hairline)] bg-[#06070A] shrink-0 flex items-center justify-center ${className}`}
      >
        <img
          ref={imgRef}
          src={thumbSrc || trimmedUrl}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      </div>
    );
  }

  return (
    <AutoResizeImage
      src={trimmedUrl}
      alt={name}
      caption={caption}
      fitMode="contain"
      maxWidthTransform={1600}
      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 80vw, 560px"
      containerClassName={`w-full h-full ${className}`}
      showExpandButton
      expandButtonPosition="bottom-right"
      expandLabel="Full Photo"
      onImageError={() => setFailed(true)}
    />
  );
}
