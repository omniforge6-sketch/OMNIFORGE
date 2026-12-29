"use client";

import { ChevronDown, ChevronUp } from "lucide-react";

interface ShowcaseExpandBarProps {
  expanded: boolean;
  totalCount: number;
  visibleCount: number;
  itemLabel: string;
  sectionId: string;
  onToggle: () => void;
}

/**
 * Compact expand/collapse control shown when a showcase grid exceeds its initial row.
 */
export function ShowcaseExpandBar({
  expanded,
  totalCount,
  visibleCount,
  itemLabel,
  sectionId,
  onToggle,
}: ShowcaseExpandBarProps) {
  const remaining = Math.max(0, totalCount - visibleCount);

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

  return (
    <div className="mt-4 sm:mt-6 flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 sm:px-5 sm:py-2 rounded-full text-xs font-semibold border transition cursor-pointer ${
          expanded
            ? "border-white/15 bg-[#11131A] hover:border-white/25 hover:bg-white/[0.06] text-gray-200"
            : "border-violet-500/45 bg-violet-600/15 hover:bg-violet-600 text-violet-200 hover:text-white shadow-[0_0_20px_rgba(124,58,237,0.22)]"
        }`}
      >
        {expanded ? (
          <>
            Show Less
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        ) : (
          <>
            Expand All {itemLabel} (+{remaining})
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </>
        )}
      </button>
      <span className="text-[11px] text-gray-400 tabular-nums">
        Showing {expanded ? totalCount : visibleCount} of {totalCount}
      </span>
    </div>
  );
}
