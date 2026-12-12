"use client";

import React, { useMemo } from "react";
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
      className="scroll-mt-16 sm:scroll-mt-20 py-12 sm:py-16 lg:py-20 border-b border-white/[0.06] bg-[#0D0F15]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-12 sm:space-y-16">
        {/* Client Logos Strip */}
        {combinedLogos.length > 0 && (
          <div className="space-y-6">
            <p className="text-center text-xs font-mono uppercase tracking-[0.2em] text-gray-400">
              Trusted by Founders, Brands &amp; Creators
            </p>
            <div className="flex flex-wrap items-center justify-center gap-4 sm:gap-8">
              {combinedLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="flex items-center gap-2.5 rounded-2xl border border-white/[0.07] bg-[#11131A] px-5 py-3 text-gray-300 hover:border-violet-500/40 transition"
                >
                  {logo.logoUrl ? (
                    <img
                      src={logo.logoUrl}
                      alt={logo.name}
                      loading="lazy"
                      decoding="async"
                      className="h-6 w-auto max-w-[110px] object-contain"
                    />
                  ) : (
                    <Building2 className="w-4 h-4 text-violet-400" aria-hidden="true" />
                  )}
                  <span className="font-display text-sm font-semibold tracking-tight">
                    {logo.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Client Feedback Grid */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <span className="text-xs font-mono uppercase tracking-[0.16em] text-violet-400">
                05 / Client Feedback
              </span>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white text-balance">
                Verified Reviews & Outcomes
              </h2>
              <p className="mt-2 max-w-xl text-sm sm:text-base text-gray-400">
                Clients can submit project feedback directly from their portal—with
                admin moderation before going live.
              </p>
            </div>
            <button
              type="button"
              onClick={onLeaveFeedback}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-xs sm:text-sm font-semibold text-violet-200 transition self-start cursor-pointer"
            >
              <MessageSquarePlus className="w-4 h-4" />
              Post Client Feedback
            </button>
          </div>

          {feedback.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A]/70 p-10 text-center space-y-2">
              <Quote className="w-8 h-8 text-violet-400 mx-auto" />
              <h3 className="font-display text-lg font-semibold text-white">
                No Approved Client Reviews Yet
              </h3>
              <p className="text-sm text-gray-400">
                Submit a review after signing in, or approve pending client reviews in
                the Admin Panel.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {feedback.map((item) => (
                <div
                  key={item.id}
                  className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6 flex flex-col justify-between gap-5 hover:border-violet-500/35 transition"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div
                        role="img"
                        aria-label={`${item.rating} out of 5 stars`}
                        className="flex items-center gap-1"
                      >
                        {Array.from({ length: item.rating }).map((_, idx) => (
                          <Star
                            key={idx}
                            aria-hidden="true"
                            className="w-4 h-4 text-amber-400 fill-amber-400"
                          />
                        ))}
                      </div>
                      <Quote className="w-4 h-4 text-violet-400/60" aria-hidden="true" />
                    </div>
                    <p className="text-sm text-gray-200 leading-relaxed">
                      &ldquo;{item.comment}&rdquo;
                    </p>
                  </div>

                  <div className="pt-4 border-t border-white/[0.06] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">
                        {item.clientName}
                      </p>
                      <p className="text-xs text-gray-400 truncate">
                        {item.clientCompany || "Verified Client"}
                      </p>
                    </div>
                    {item.projectTitle && (
                      <span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[10px] font-mono text-violet-300 truncate max-w-[140px]">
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
