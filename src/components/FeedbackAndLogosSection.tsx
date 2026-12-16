"use client";

import { useMemo, useState } from "react";
import { Building2, MessageSquarePlus, Quote, Star } from "lucide-react";
import type { ClientLogoItem, FeedbackItem, ProjectItem } from "@/types/domain";

interface FeedbackAndLogosSectionProps {
  clientLogos: ClientLogoItem[];
  projects: ProjectItem[];
  feedback: FeedbackItem[];
  onLeaveFeedback: () => void;
}

export function FeedbackAndLogosSection({
  clientLogos,
  projects,
  feedback,
  onLeaveFeedback,
}: FeedbackAndLogosSectionProps) {
  const [brokenLogos, setBrokenLogos] = useState<Record<string, boolean>>({});
  // Combine explicit site client logos with unique client names/logos from projects
  const combinedLogos = useMemo(() => {
    const items: ClientLogoItem[] = [...(clientLogos || [])];
    const seen = new Set(
      items.map((l) => (l.name || "").toLowerCase()).filter(Boolean)
    );

    (projects || []).forEach((p) => {
      if (p.clientName && !seen.has(p.clientName.toLowerCase())) {
        seen.add(p.clientName.toLowerCase());
        items.push({
          id: `proj-logo-${p.id}`,
          name: p.clientName,
          logoUrl: p.clientLogoUrl || "",
        });
      }
    });
    return items;
  }, [clientLogos, projects]);

  return (
    <section
      id="feedback"
      className="scroll-mt-14 sm:scroll-mt-20 py-7 sm:py-16 lg:py-20 border-b border-[var(--of-hairline)] bg-[var(--of-surface-1)]/60"
    >
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 space-y-7 sm:space-y-16">
        {/* Client Logos Strip */}
        {combinedLogos.length > 0 && (
          <div className="space-y-3 sm:space-y-6">
            <p className="text-center text-[10px] sm:text-xs font-mono uppercase tracking-[0.2em] text-gray-400">
              Trusted by Founders, Brands &amp; Creators
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-8">
              {combinedLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="flex items-center gap-1.5 sm:gap-2.5 rounded-xl sm:rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-3 py-1.5 sm:px-5 sm:py-3 text-gray-300 hover:border-violet-500/40 transition"
                >
                  {logo.logoUrl && !brokenLogos[logo.logoUrl] ? (
                    <img
                      src={logo.logoUrl}
                      alt={logo.name}
                      width={110}
                      height={24}
                      loading="lazy"
                      decoding="async"
                      onError={() =>
                        setBrokenLogos((prev) => ({
                          ...prev,
                          [logo.logoUrl]: true,
                        }))
                      }
                      className="h-4 sm:h-6 w-auto max-w-[85px] sm:max-w-[110px] object-contain"
                    />
                  ) : (
                    <Building2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400" aria-hidden="true" />
                  )}
                  <span className="font-display text-xs sm:text-sm font-semibold tracking-tight">
                    {logo.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Client Feedback Grid */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 sm:gap-4 mb-5 sm:mb-10">
            <div>
              <span className="text-[10px] sm:text-xs font-mono uppercase tracking-[0.16em] text-violet-400">
                05 / Client Feedback
              </span>
              <h2 className="mt-1 sm:mt-2 font-display text-lg sm:text-4xl font-bold text-white text-balance">
                Verified Reviews &amp; Outcomes
              </h2>
              <p className="mt-1 sm:mt-2 max-w-xl text-[11px] sm:text-base text-gray-400">
                Verified client project reviews posted from Client Portal.
              </p>
            </div>
            <button
              type="button"
              onClick={onLeaveFeedback}
              className="inline-flex items-center gap-1.5 sm:gap-2 min-h-[38px] px-3 py-1.5 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-[11px] sm:text-sm font-semibold text-violet-200 transition self-start cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              Post Feedback
            </button>
          </div>

          {feedback.length === 0 ? (
            <div className="rounded-2xl sm:rounded-3xl border border-dashed border-white/15 bg-[#11131A]/70 p-6 sm:p-10 text-center space-y-2">
              <Quote className="w-6 h-6 sm:w-8 sm:h-8 text-violet-400 mx-auto" />
              <h3 className="font-display text-base sm:text-lg font-semibold text-white">
                No Approved Client Reviews Yet
              </h3>
              <p className="text-xs sm:text-sm text-gray-400">
                Submit a review after signing in, or approve pending reviews in Admin.
              </p>
            </div>
          ) : (
            <div className="flex overflow-x-auto no-scrollbar snap-x gap-2.5 -mx-3 px-3 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-6">
              {feedback.map((item) => (
                <div
                  key={item.id}
                  className="w-[78vw] max-w-[290px] sm:w-auto sm:max-w-none shrink-0 snap-start rounded-xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-3.5 sm:p-6 flex flex-col justify-between gap-3 sm:gap-5 hover:border-violet-500/35 transition"
                >
                  <div className="space-y-2.5 sm:space-y-4">
                    <div className="flex items-center justify-between">
                      <div
                        role="img"
                        aria-label={`${Math.min(5, Math.max(0, Math.round(Number(item.rating) || 0)))} out of 5 stars`}
                        className="flex items-center gap-0.5 sm:gap-1"
                      >
                        {Array.from({
                          length: Math.min(5, Math.max(0, Math.round(Number(item.rating) || 0))),
                        }).map((_, idx) => (
                          <Star
                            key={idx}
                            aria-hidden="true"
                            className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 fill-amber-400"
                          />
                        ))}
                      </div>
                      <Quote className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400/60" aria-hidden="true" />
                    </div>
                    <p className="text-xs sm:text-sm text-gray-200 leading-relaxed line-clamp-4 sm:line-clamp-none">
                      &ldquo;{item.comment}&rdquo;
                    </p>
                  </div>

                  <div className="pt-2.5 sm:pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-white truncate">
                        {item.clientName}
                      </p>
                      <p className="text-[10px] sm:text-xs text-gray-400 truncate">
                        {item.clientCompany || "Verified Client"}
                      </p>
                    </div>
                    {item.projectTitle && (
                      <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 sm:px-2.5 sm:py-1 text-[9px] sm:text-[10px] font-mono text-violet-300 truncate max-w-[100px] sm:max-w-[140px]">
                        {item.projectTitle}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
