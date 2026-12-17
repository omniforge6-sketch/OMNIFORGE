"use client";

import { useState } from "react";
import { Maximize2 } from "lucide-react";
import { useImageLightbox } from "@/context/ImageLightboxContext";
import {
  getAutoResizedImageUrl,
  type LightboxImageItem,
} from "@/lib/image-resize";

interface AutoResizeImageProps {
  src: string;
  alt: string;
  caption?: string;
  gallery?: LightboxImageItem[];
  galleryIndex?: number;
  maxWidthTransform?: number;
  priority?: boolean;
  fitMode?: "fluid" | "contain";
  containerClassName?: string;
  imgClassName?: string;
  showExpandButton?: boolean;
  expandButtonPosition?: "top-right" | "bottom-right";
  expandLabel?: string;
  allowClickToExpand?: boolean;
  onImageError?: () => void;
}

/**
 * Displays an image without cropping (`object-contain`), automatically scaled
 * with responsive Cloudinary `c_limit` delivery and an optional full-display
 * lightbox trigger.
 */
export function AutoResizeImage({
  src,
  alt,
  caption,
  gallery,
  galleryIndex = 0,
  maxWidthTransform = 1400,
  priority = false,
  fitMode = "fluid",
  containerClassName = "",
  imgClassName = "",
  showExpandButton = true,
  expandButtonPosition = "bottom-right",
  expandLabel = "Full Size",
  allowClickToExpand = true,
  onImageError,
}: AutoResizeImageProps) {
  const { openImage, openGallery } = useImageLightbox();
  const [failed, setFailed] = useState(false);

  const optimizedSrc = getAutoResizedImageUrl(src, maxWidthTransform);
  if (!optimizedSrc || failed) return null;

  function handleExpand() {
    if (gallery && gallery.length > 0) {
      openGallery(gallery, galleryIndex);
    } else {
      openImage(src, alt, caption);
    }
  }

  const baseImgClass =
    fitMode === "contain"
      ? "w-full h-full object-contain"
      : "w-full h-auto max-w-full object-contain mx-auto";

  const posClass =
    expandButtonPosition === "top-right"
      ? "top-2 right-2 sm:top-3 sm:right-3"
      : "bottom-2 right-2 sm:bottom-3 sm:right-3";

  return (
    <div
      className={`relative group flex items-center justify-center bg-[#06070A] ${containerClassName}`}
    >
      {allowClickToExpand ? (
        <button
          type="button"
          onClick={handleExpand}
          aria-label={`View ${alt} in full display size`}
          title="Click to view in full display size"
          className="relative w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 rounded-[inherit]"
        >
          <img
            src={optimizedSrc}
            alt={alt}
            fetchPriority={priority ? "high" : undefined}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            onError={() => {
              setFailed(true);
              onImageError?.();
            }}
            className={`${baseImgClass} ${imgClassName}`}
          />
          {showExpandButton && (
            <span
              aria-hidden="true"
              className={`absolute ${posClass} z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/75 group-hover:bg-violet-600/95 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-white backdrop-blur-md shadow-lg transition`}
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">{expandLabel}</span>
            </span>
          )}
        </button>
      ) : (
        <>
          <img
            src={optimizedSrc}
            alt={alt}
            fetchPriority={priority ? "high" : undefined}
            loading={priority ? undefined : "lazy"}
            decoding="async"
            onError={() => {
              setFailed(true);
              onImageError?.();
            }}
            className={`${baseImgClass} ${imgClassName}`}
          />
          {showExpandButton && (
            <button
              type="button"
              onClick={handleExpand}
              aria-label={`Open ${alt} in full size`}
              title="View in full display size"
              className={`absolute ${posClass} z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/75 hover:bg-violet-600/95 px-2.5 py-1 text-[10px] sm:text-[11px] font-medium text-white backdrop-blur-md shadow-lg transition cursor-pointer`}
            >
              <Maximize2 className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">{expandLabel}</span>
            </button>
          )}
        </>
      )}
    </div>
  );
}
