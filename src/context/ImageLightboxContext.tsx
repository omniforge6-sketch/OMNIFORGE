"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  getAutoResizedImageUrl,
  type LightboxImageItem,
} from "@/lib/image-resize";

interface LightboxState {
  items: LightboxImageItem[];
  index: number;
}

interface ImageLightboxContextValue {
  openImage: (url: string, title?: string, caption?: string) => void;
  openGallery: (items: LightboxImageItem[], startIndex?: number) => void;
  closeLightbox: () => void;
}

const ImageLightboxContext = createContext<ImageLightboxContextValue | null>(null);

export function useImageLightbox(): ImageLightboxContextValue {
  const ctx = useContext(ImageLightboxContext);
  if (!ctx) {
    return {
      openImage: () => {},
      openGallery: () => {},
      closeLightbox: () => {},
    };
  }
  return ctx;
}

export function ImageLightboxProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<LightboxState | null>(null);
  const [fitMode, setFitMode] = useState<"display" | "native">("display");
  const [zoom, setZoom] = useState<number>(1);
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const closeLightbox = useCallback(() => {
    setState(null);
    setFitMode("display");
    setZoom(1);
    setNaturalSize(null);
  }, []);

  const openGallery = useCallback(
    (items: LightboxImageItem[], startIndex: number = 0) => {
      const cleaned = items
        .map((item) => ({
          ...item,
          url: (item.url || "").trim(),
        }))
        .filter((item) => Boolean(item.url));
      if (cleaned.length === 0) return;

      const safeIndex = Math.max(0, Math.min(startIndex, cleaned.length - 1));
      setFitMode("display");
      setZoom(1);
      setNaturalSize(null);
      setState({ items: cleaned, index: safeIndex });
    },
    []
  );

  const openImage = useCallback(
    (url: string, title?: string, caption?: string) => {
      openGallery([{ url, title, caption }], 0);
    },
    [openGallery]
  );

  const goPrev = useCallback(() => {
    setNaturalSize(null);
    setZoom(1);
    setFitMode("display");
    setState((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      return {
        ...prev,
        index: (prev.index - 1 + prev.items.length) % prev.items.length,
      };
    });
  }, []);

  const goNext = useCallback(() => {
    setNaturalSize(null);
    setZoom(1);
    setFitMode("display");
    setState((prev) => {
      if (!prev || prev.items.length <= 1) return prev;
      return {
        ...prev,
        index: (prev.index + 1) % prev.items.length,
      };
    });
  }, []);

  const isOpen = Boolean(state);

  useEffect(() => {
    if (!isOpen) return;

    previousFocusRef.current = document.activeElement as HTMLElement | null;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    const raf = window.requestAnimationFrame(() => {
      panelRef.current?.focus({ preventScroll: true });
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeLightbox();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        setFitMode("native");
        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      } else if (e.key === "-") {
        e.preventDefault();
        setFitMode("native");
        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      } else if (e.key === "0") {
        e.preventDefault();
        setFitMode("display");
        setZoom(1);
      } else if (e.key === "Tab" && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        ).filter((el) => el.offsetParent !== null);
        if (focusable.length === 0) {
          e.preventDefault();
          panelRef.current.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!panelRef.current.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
      previousFocusRef.current?.focus?.({ preventScroll: true });
    };
  }, [isOpen, closeLightbox, goPrev, goNext]);

  const currentItem = state ? state.items[state.index] : null;
  const hasMultiple = Boolean(state && state.items.length > 1);
  const displayUrl = currentItem
    ? getAutoResizedImageUrl(currentItem.url, 0)
    : "";

  return (
    <ImageLightboxContext.Provider
      value={{ openImage, openGallery, closeLightbox }}
    >
      {children}

      {state && currentItem && (
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label={currentItem.title || "Full size image preview"}
          tabIndex={-1}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              closeLightbox();
            }
          }}
          className="fixed inset-0 z-[var(--of-z-lightbox,80)] bg-black/95 backdrop-blur-xl flex flex-col focus:outline-none overscroll-contain"
        >
          {/* Top Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-6 py-2.5 sm:py-3.5 border-b border-white/10 bg-[#08090C]/90 shrink-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-xs sm:text-sm font-semibold text-white truncate max-w-[60vw] sm:max-w-md">
                  {currentItem.title || "Full Size Image"}
                </p>
                {hasMultiple && (
                  <span className="rounded-full border border-violet-500/35 bg-violet-600/20 px-2 py-0.5 text-[10px] font-mono text-violet-200">
                    {state.index + 1} / {state.items.length}
                  </span>
                )}
                {naturalSize && (
                  <span className="hidden sm:inline-flex rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-mono text-gray-300 tabular-nums">
                    {naturalSize.width} × {naturalSize.height} px
                  </span>
                )}
              </div>
              {currentItem.caption && (
                <p className="text-[11px] text-gray-400 truncate max-w-xl mt-0.5">
                  {currentItem.caption}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (fitMode === "display") {
                    setFitMode("native");
                    setZoom(1);
                  } else {
                    setFitMode("display");
                    setZoom(1);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.12] text-[11px] font-medium text-gray-100 transition cursor-pointer"
                title={
                  fitMode === "display"
                    ? "Switch to 1:1 natural pixel size"
                    : "Auto-fit to full display"
                }
              >
                {fitMode === "display" ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                    <span className="hidden sm:inline">1:1 Original</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                    <span className="hidden sm:inline">Fit Display</span>
                  </>
                )}
              </button>

              <button
                type="button"
                aria-label="Zoom out"
                onClick={() => {
                  setFitMode("native");
                  setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
                }}
                className="p-1.5 sm:p-2 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.12] text-gray-200 transition cursor-pointer"
              >
                <ZoomOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </button>

              <span className="hidden sm:inline-block min-w-[3.2rem] text-center text-[11px] font-mono text-gray-300 tabular-nums">
                {fitMode === "display" ? "AUTO" : `${Math.round(zoom * 100)}%`}
              </span>

              <button
                type="button"
                aria-label="Zoom in"
                onClick={() => {
                  setFitMode("native");
                  setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
                }}
                className="p-1.5 sm:p-2 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.12] text-gray-200 transition cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </button>

              {fitMode === "native" && (
                <button
                  type="button"
                  aria-label="Reset auto fit display"
                  onClick={() => {
                    setFitMode("display");
                    setZoom(1);
                  }}
                  className="p-1.5 sm:p-2 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.12] text-gray-200 transition cursor-pointer"
                  title="Reset to Auto-Fit Display"
                >
                  <RotateCcw className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                </button>
              )}

              <a
                href={currentItem.url}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 sm:p-2 rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.12] text-gray-200 transition"
                aria-label="Open original image in new tab"
                title="Open original file in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={closeLightbox}
                aria-label="Close full size preview"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Close</span>
              </button>
            </div>
          </div>

          {/* Main Full-Display Image Viewport */}
          <div
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) {
                closeLightbox();
              }
            }}
            className={`relative flex-1 min-h-0 flex items-center justify-center p-2 sm:p-6 ${
              fitMode === "native" ? "overflow-auto" : "overflow-hidden"
            }`}
          >
            {hasMultiple && (
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous image"
                className="fixed left-2 sm:left-5 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full border border-white/20 bg-black/75 hover:bg-violet-600 text-white shadow-xl transition cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" aria-hidden="true" />
              </button>
            )}

            <img
              key={currentItem.url}
              src={displayUrl}
              alt={currentItem.title || "Full size image"}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setNaturalSize({
                    width: img.naturalWidth,
                    height: img.naturalHeight,
                  });
                }
              }}
              style={
                fitMode === "native" && naturalSize
                  ? {
                      width: `${Math.round(naturalSize.width * zoom)}px`,
                      height: `${Math.round(naturalSize.height * zoom)}px`,
                    }
                  : fitMode === "native"
                    ? { transform: `scale(${zoom})`, transformOrigin: "center" }
                    : undefined
              }
              className={
                fitMode === "display"
                  ? "w-full h-full max-w-[96vw] max-h-[82dvh] object-contain select-none rounded-lg"
                  : "max-w-none max-h-none object-contain select-none rounded-lg"
              }
            />

            {hasMultiple && (
              <button
                type="button"
                onClick={goNext}
                aria-label="Next image"
                className="fixed right-2 sm:right-5 top-1/2 -translate-y-1/2 z-10 p-2.5 sm:p-3 rounded-full border border-white/20 bg-black/75 hover:bg-violet-600 text-white shadow-xl transition cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Thumbnail Strip for Multi-Image Galleries */}
          {hasMultiple && (
            <div className="border-t border-white/10 bg-[#08090C]/90 px-3 sm:px-6 py-2.5 flex items-center justify-center gap-2 overflow-x-auto no-scrollbar shrink-0">
              {state.items.map((item, idx) => (
                <button
                  key={`${item.url}-${idx}`}
                  type="button"
                  onClick={() => {
                    setNaturalSize(null);
                    setFitMode("display");
                    setZoom(1);
                    setState((prev) => (prev ? { ...prev, index: idx } : prev));
                  }}
                  aria-label={`View image ${idx + 1}`}
                  aria-pressed={idx === state.index}
                  className={`w-14 h-10 sm:w-16 sm:h-12 rounded-lg overflow-hidden border bg-[#0F1014] flex items-center justify-center transition shrink-0 cursor-pointer ${
                    idx === state.index
                      ? "border-violet-500 ring-2 ring-violet-500/40"
                      : "border-white/15 opacity-60 hover:opacity-100"
                  }`}
                >
                  <img
                    src={getAutoResizedImageUrl(item.url, 300)}
                    alt={item.title || `Thumbnail ${idx + 1}`}
                    loading="lazy"
                    className="w-full h-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </ImageLightboxContext.Provider>
  );
}
