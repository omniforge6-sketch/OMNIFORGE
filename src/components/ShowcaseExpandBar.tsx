"use client";

import { ChevronDown, ChevronUp } from "lucide-react";

interface ResponsiveExpandCounts {
  mobile: number;
  tablet: number;
  desktop: number;
}

interface ShowcaseExpandBarProps {
  expanded: boolean;
  totalCount: number;
  visibleCount?: number;
  responsiveCounts?: ResponsiveExpandCounts;
  itemLabel: string;
  sectionId: string;
  onToggle: () => void;
}

/**
 * Compact, hydration-safe expand/collapse bar. When `responsiveCounts` is provided,
 * the button visibility, `(+N)` delta, and `Showing X of Y` readout automatically
 * adapt across mobile, tablet, and desktop via pure CSS breakpoints.
 */
export function ShowcaseExpandBar({
  expanded,
  totalCount,
  visibleCount = totalCount,
  responsiveCounts,
  itemLabel,
  sectionId,
  onToggle,
}: ShowcaseExpandBarProps) {
  function handleClick() {
    const willCollapse = expanded;
    onToggle();
    if (willCollapse && typeof window !== "undefined") {
      const target = document.getElementById(sectionId);
      if (target) {
        const reduceMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        window.requestAnimationFrame(() => {
          target.scrollIntoView({
            behavior: reduceMotion ? "auto" : "smooth",
            block: "start",
          });
        });
      }
    }
  }

  let wrapperVisibility = "flex";
  if (responsiveCounts && !expanded) {
    const needsMobile = totalCount > responsiveCounts.mobile;
    const needsTablet = totalCount > responsiveCounts.tablet;
    const needsDesktop = totalCount > responsiveCounts.desktop;
    if (!needsMobile && !needsTablet && !needsDesktop) return null;

    if (needsMobile && needsTablet && needsDesktop) {
      wrapperVisibility = "flex";
    } else if (needsMobile && needsTablet && !needsDesktop) {
      wrapperVisibility = "flex lg:hidden";
    } else if (needsMobile && !needsTablet && !needsDesktop) {
      wrapperVisibility = "flex sm:hidden";
    } else if (!needsMobile && needsTablet && needsDesktop) {
      wrapperVisibility = "hidden sm:flex";
    } else if (!needsMobile && !needsTablet && needsDesktop) {
      wrapperVisibility = "hidden lg:flex";
    }
  }

  const remainingMobile = responsiveCounts
    ? Math.max(0, totalCount - responsiveCounts.mobile)
    : Math.max(0, totalCount - visibleCount);
  const remainingTablet = responsiveCounts
    ? Math.max(0, totalCount - responsiveCounts.tablet)
    : remainingMobile;
  const remainingDesktop = responsiveCounts
    ? Math.max(0, totalCount - responsiveCounts.desktop)
    : remainingMobile;

  return (
    <div
      className={`mt-3 sm:mt-4 ${wrapperVisibility} flex-col sm:flex-row items-center justify-center gap-1.5 sm:gap-2.5`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 sm:px-4 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
          expanded
            ? "border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] hover:bg-[var(--of-surface-2)] text-gray-200"
            : "border-violet-500/45 bg-violet-600/15 hover:bg-violet-600 text-violet-200 hover:text-white shadow-[0_0_16px_rgba(124,58,237,0.2)]"
        }`}
      >
        {expanded ? (
          <>
            Show Less
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        ) : responsiveCounts ? (
          <>
            Expand All {itemLabel}{" "}
            <span className="sm:hidden">(+{remainingMobile})</span>
            <span className="hidden sm:inline lg:hidden">(+{remainingTablet})</span>
            <span className="hidden lg:inline">(+{remainingDesktop})</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        ) : (
          <>
            Expand All {itemLabel} (+{Math.max(0, totalCount - visibleCount)})
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        )}
      </button>

      <span className="text-[10px] sm:text-[11px] text-gray-400 tabular-nums">
        {expanded || !responsiveCounts ? (
          <>
            Showing {expanded ? totalCount : visibleCount} of {totalCount}
          </>
        ) : (
          <>
            <span className="sm:hidden">
              Showing {Math.min(responsiveCounts.mobile, totalCount)} of {totalCount}
            </span>
            <span className="hidden sm:inline lg:hidden">
              Showing {Math.min(responsiveCounts.tablet, totalCount)} of {totalCount}
            </span>
            <span className="hidden lg:inline">
              Showing {Math.min(responsiveCounts.desktop, totalCount)} of {totalCount}
            </span>
          </>
        )}
      </span>
    </div>
  );
}
