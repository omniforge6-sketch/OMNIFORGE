"use client";

import { useEffect, useMemo, useState } from "react";
import { MessageSquarePlus, Quote, Star } from "lucide-react";
import type { ClientLogoItem, FeedbackItem, ProjectItem } from "@/types/domain";

function getInitials(name: string): string {
  const parts = (name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function ClientLogoAvatar({ logoUrl, name }: { logoUrl?: string; name: string }) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const trimmedUrl = (logoUrl || "").trim();
  if (!trimmedUrl || failed) {
    return (
      <span
        aria-hidden="true"
        className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-violet-600/20 border border-violet-500/40 text-violet-200 text-[9px] sm:text-[10px] font-semibold flex items-center justify-center shrink-0"
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      ref={(el) => {
        if (el && el.complete && el.naturalWidth === 0) {
          setFailed(true);
        }
      }}
      src={trimmedUrl}
      alt={name}
      width={110}
      height={24}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="h-4 sm:h-6 w-auto max-w-[85px] sm:max-w-[110px] object-contain shrink-0"
    />
  );
}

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
      className="scroll-mt-12 sm:scroll-mt-14 py-3 sm:py-6 lg:py-7 border-b border-[var(--of-hairline)] bg-[var(--of-surface-1)]/60"
    >
      <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6 space-y-3 sm:space-y-6">
        {/* Client Logos Strip */}
        {combinedLogos.length > 0 && (
          <div className="space-y-2 sm:space-y-6">
            <p className="text-center text-[9px] sm:text-xs font-mono uppercase tracking-[0.2em] text-gray-400">
              Trusted by Founders, Brands &amp; Creators
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5 sm:gap-8">
              {combinedLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="flex items-center gap-1 sm:gap-2 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-2 py-1 sm:px-4 sm:py-2 text-gray-300 hover:border-violet-500/40 transition"
                >
                  <ClientLogoAvatar logoUrl={logo.logoUrl} name={logo.name} />
                  <span className="font-display text-[10px] sm:text-sm font-semibold tracking-tight">
                    {logo.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Client Feedback Grid */}
        <div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-1.5 sm:gap-3 mb-2.5 sm:mb-5">
            <div>
              <span className="text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-400">
                Client Reviews
              </span>
              <h2 className="mt-0.5 sm:mt-1 font-display text-sm sm:text-lg lg:text-xl font-bold text-white text-balance">
                What Our Clients Say
              </h2>
              <p className="mt-0.5 sm:mt-1 max-w-xl text-[10px] sm:text-xs text-gray-300">
                Honest feedback from businesses and founders who worked with us.
              </p>
            </div>
            <button
              type="button"
              onClick={onLeaveFeedback}
              className="inline-flex items-center gap-1 sm:gap-2 min-h-[30px] sm:min-h-[38px] px-2.5 py-1 sm:px-4 sm:py-2.5 rounded-lg sm:rounded-xl border border-violet-500/40 bg-violet-500/10 hover:bg-violet-500/20 text-[10px] sm:text-sm font-semibold text-violet-200 transition self-start cursor-pointer"
            >
              <MessageSquarePlus className="w-3 h-3 sm:w-4 sm:h-4" aria-hidden="true" />
              Post Feedback
            </button>
          </div>

          {feedback.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] p-4 sm:p-8 text-center space-y-1.5 sm:space-y-2">
              <Quote className="w-5 h-5 sm:w-8 sm:h-8 text-violet-400 mx-auto" />
              <h3 className="font-display text-sm sm:text-lg font-semibold text-white">
                Client Reviews Coming Soon
              </h3>
              <p className="text-[11px] sm:text-sm text-gray-400">
                Worked with OMNIFORGE recently? Sign in to share your review.
              </p>
            </div>
          ) : (
            <div
              className={
                feedback.length === 1
                  ? "max-w-[260px] sm:max-w-xl mx-auto"
                  : feedback.length === 2
                    ? "grid grid-cols-2 gap-2 sm:gap-3.5 max-w-3xl mx-auto"
                    : feedback.length === 3
                      ? "flex overflow-x-auto no-scrollbar snap-x gap-2 -mx-2.5 px-2.5 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:gap-3.5"
                      : "flex overflow-x-auto no-scrollbar snap-x gap-2 -mx-2.5 px-2.5 pb-1 sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 lg:grid-cols-4 sm:gap-3.5"
              }
            >
              {feedback.map((item) => (
                <div
                  key={item.id}
                  className={`${
                    feedback.length >= 3
                      ? "w-[54vw] max-w-[180px] sm:w-auto sm:max-w-none shrink-0 snap-start"
                      : "w-full min-w-0"
                  } rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-1)] shadow-[0_14px_32px_-20px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.04)] p-2 sm:p-4 flex flex-col justify-between gap-1.5 sm:gap-3 hover:bg-[var(--of-surface-2)] hover:border-violet-500/40 transition`}
                >
                  <div className="space-y-1 sm:space-y-2.5">
                    <div className="flex items-center justify-between gap-1">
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
                            className="w-2.5 h-2.5 sm:w-4 sm:h-4 text-amber-400 fill-amber-400"
                          />
                        ))}
                      </div>
                      <Quote className="w-3 h-3 sm:w-4 sm:h-4 text-violet-400/60 shrink-0" aria-hidden="true" />
                    </div>
                    <p className="text-[10px] sm:text-sm text-gray-200 leading-snug sm:leading-relaxed line-clamp-3 sm:line-clamp-none break-words">
                      &ldquo;{item.comment}&rdquo;
                    </p>
                  </div>

                  <div className="pt-1.5 sm:pt-3.5 border-t border-[var(--of-hairline)] flex flex-col items-start gap-1 sm:gap-2">
                    <div className="w-full min-w-0">
                      <p className="text-[10px] sm:text-sm font-semibold text-white break-words">
                        {item.clientName}
                      </p>
                      <p className="text-[9px] sm:text-xs text-gray-400 break-words">
                        {item.clientCompany || "Verified Client"}
                      </p>
                    </div>
                    {item.projectTitle && (
                      <span className="rounded-md border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-1.5 py-0.5 sm:px-2 text-[8.5px] sm:text-[10px] font-mono text-violet-300 break-words max-w-full">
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
