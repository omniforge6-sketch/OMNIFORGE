"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers, Shield, Sparkles, Star } from "lucide-react";
import { ServiceIcon } from "@/components/ServiceIcon";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import ShinyText from "@/components/react-bits/ShinyText";
import Magnet from "@/components/react-bits/Magnet";
import type { ProjectItem, ServiceItem, SiteSettings } from "@/types/domain";

interface HeroSectionProps {
  settings: SiteSettings;
  services: ServiceItem[];
  featuredProject?: ProjectItem;
  stats: {
    activeServices: number;
    projectsDelivered: number;
    averageRating: number;
    reviewCount: number;
  };
  needsSetup: boolean;
  onOpenHireUs: () => void;
  onSelectServiceTab: (serviceId: string) => void;
}

export function HeroSection({
  settings,
  services,
  featuredProject,
  stats,
  needsSetup,
  onOpenHireUs,
  onSelectServiceTab,
}: HeroSectionProps) {
  return (
    <section className="relative overflow-hidden border-b border-white/[0.06]">
      {/* Ambient electric-violet radial glows */}
      <div className="pointer-events-none absolute -top-40 left-1/4 h-[500px] w-[500px] rounded-full bg-violet-600/15 blur-[140px]" />
      <div className="pointer-events-none absolute bottom-0 right-10 h-[360px] w-[360px] rounded-full bg-fuchsia-600/10 blur-[120px]" />
      <div className="obsidian-grid pointer-events-none absolute inset-0 opacity-60" />

      <div className="relative mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6 pt-3 pb-4 sm:pt-5 sm:pb-7 lg:pt-6 lg:pb-8">
        {needsSetup && (
          <div className="mb-4 sm:mb-10 rounded-xl sm:rounded-2xl border border-violet-500/30 bg-violet-600/10 px-3 py-2 sm:px-4 sm:py-3 flex flex-wrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 text-[11px] sm:text-sm text-violet-200">
              <Shield className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400 shrink-0" aria-hidden="true" />
              <span>
                First-time setup is ready — create your primary Admin account to start customizing.
              </span>
            </div>
            <Link
              href="/setup"
              className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-lg sm:rounded-xl bg-violet-600 hover:bg-violet-500 text-[11px] sm:text-xs font-semibold text-white transition"
            >
              Setup
              <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 lg:gap-8 items-center">
          {/* Asymmetric Left Column (7 cols) */}
          <div className="lg:col-span-7 space-y-2.5 sm:space-y-4">
            <div className="inline-flex items-center gap-1.5 sm:gap-2 rounded-full border border-[var(--of-hairline)] bg-[var(--of-surface-1)]/90 px-2.5 sm:px-4 py-1 sm:py-1.5 text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-violet-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
              <span
                className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-violet-400 animate-pulse motion-reduce:animate-none shrink-0"
                aria-hidden="true"
              />
              <ShinyText
                text={settings.heroBadge}
                color="#C4B5FD"
                shineColor="#FFFFFF"
                speed={2.8}
                delay={1.5}
              />
            </div>

            <h1 className="font-display text-xl sm:text-3xl lg:text-4xl font-bold tracking-[-0.03em] text-[var(--of-ink-primary)] leading-[1.1] text-balance">
              {settings.heroHeadline}
            </h1>

            <p className="max-w-xl text-[11px] sm:text-sm lg:text-[15px] text-[#d0d6e0]/80 leading-relaxed">
              {settings.heroSubheadline}
            </p>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5 pt-0.5">
              <Magnet padding={48} magnetStrength={5} maxOffset={6} wrapperClassName="w-full sm:w-auto" innerClassName="w-full sm:w-auto">
                <button
                  type="button"
                  onClick={onOpenHireUs}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-violet-600 hover:bg-violet-500 text-[11px] sm:text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.4),inset_0_1px_0_rgba(255,255,255,0.2)] transition cursor-pointer"
                >
                  <span>Hire Us</span>
                  <span className="hidden sm:inline">— Start a Project</span>
                  <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
                </button>
              </Magnet>
              <a
                href={services.length > 0 ? "#service-tabs" : "#services"}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:border-white/25 hover:bg-[var(--of-surface-2)] text-[11px] sm:text-xs font-medium text-[var(--of-ink-primary)] transition"
              >
                Explore Services
                <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden="true" />
              </a>
            </div>

            {/* Live Dynamic Telemetry Strip */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 pt-2 sm:pt-3 border-t border-white/[0.08] max-w-md">
              <div>
                <p className="font-display text-base sm:text-xl lg:text-2xl font-bold text-white tabular-nums">
                  {stats.activeServices}
                </p>
                <p className="text-[10px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  Service Tracks
                </p>
              </div>
              <div>
                <p className="font-display text-base sm:text-xl lg:text-2xl font-bold text-white tabular-nums">
                  {stats.projectsDelivered}
                </p>
                <p className="text-[10px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  Showcased Builds
                </p>
              </div>
              <div>
                <p className="font-display text-base sm:text-xl lg:text-2xl font-bold text-white tabular-nums flex items-center gap-1 sm:gap-1.5">
                  {stats.reviewCount > 0 ? stats.averageRating : "—"}
                  <Star
                    className="w-3 h-3 sm:w-4 sm:h-4 text-amber-400 fill-amber-400"
                    aria-hidden="true"
                  />
                </p>
                <p className="text-[10px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  {stats.reviewCount > 0
                    ? `${stats.reviewCount} Reviews`
                    : "Verified"}
                </p>
              </div>
            </div>
          </div>

          {/* Asymmetric Right Column (5 cols) */}
          <div className="lg:col-span-5">
            <div className="linear-panel relative max-w-[295px] mx-auto sm:max-w-none rounded-lg p-2 sm:p-3.5">
              <div className="flex items-center justify-between border-b border-[var(--of-hairline)] pb-1.5 sm:pb-2.5 mb-1.5 sm:mb-3">
                <div className="flex items-center gap-1 sm:gap-2">
                  <Sparkles className="w-3 h-3 sm:w-4 sm:h-4 text-violet-400" aria-hidden="true" />
                  <span className="text-[9px] sm:text-xs font-medium uppercase tracking-wider text-gray-300">
                    {settings.heroMediaUrl
                      ? "Studio Showcase"
                      : featuredProject
                        ? "Featured Project"
                        : "What We Build"}
                  </span>
                </div>
                <span className="text-[8.5px] sm:text-[11px] font-medium text-violet-200 bg-violet-500/15 border border-violet-500/30 px-2 sm:px-2.5 py-0.5 rounded-full">
                  Featured
                </span>
              </div>

              {settings.heroMediaUrl ? (
                <div className="overflow-hidden rounded-lg border border-[var(--of-hairline)] bg-[#06070A] flex items-center justify-center">
                  {settings.heroMediaType === "video" ? (
                    <video
                      src={settings.heroMediaUrl}
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="w-full h-auto max-h-[120px] sm:max-h-[260px] object-contain"
                    />
                  ) : (
                    <AutoResizeImage
                      src={settings.heroMediaUrl}
                      alt={settings.brandName}
                      caption={settings.heroBadge}
                      priority
                      fitMode="fluid"
                      containerClassName="w-full"
                      imgClassName="max-h-[120px] sm:max-h-[260px]"
                      expandButtonPosition="top-right"
                    />
                  )}
                </div>
              ) : featuredProject && featuredProject.media?.[0]?.url ? (
                <div className="space-y-1.5 sm:space-y-2.5">
                  <div className="overflow-hidden rounded-md sm:rounded-lg border border-[var(--of-hairline)] bg-[#06070A] flex items-center justify-center">
                    {featuredProject.media[0].type === "video" ? (
                      <video
                        src={featuredProject.media[0].url}
                        autoPlay
                        muted
                        loop
                        playsInline
                        className="w-full h-auto max-h-[115px] sm:max-h-[240px] object-contain"
                      />
                    ) : (
                      <AutoResizeImage
                        src={featuredProject.media[0].url}
                        alt={featuredProject.title}
                        caption={featuredProject.summary}
                        gallery={featuredProject.media
                          .filter((m) => m.type !== "video" && m.url)
                          .map((m, idx) => ({
                            url: m.url,
                            title: featuredProject.title,
                            caption: m.caption || `Image ${idx + 1} · ${featuredProject.category}`,
                          }))}
                        priority
                        fitMode="fluid"
                        containerClassName="w-full"
                        imgClassName="max-h-[115px] sm:max-h-[240px]"
                        expandButtonPosition="top-right"
                      />
                    )}
                  </div>
                  <div>
                    <span className="text-[9px] sm:text-[11px] uppercase tracking-wider text-violet-300 font-semibold">
                      {featuredProject.category}
                    </span>
                    <h3 className="font-display text-xs sm:text-lg font-bold text-white mt-0.5 leading-snug">
                      {featuredProject.title}
                    </h3>
                    {(() => {
                      const titleNorm = (featuredProject.title || "").trim().toLowerCase();
                      const summaryClean = (featuredProject.summary || "").trim();
                      const descClean = (featuredProject.description || "").trim();
                      const secondaryText =
                        summaryClean && summaryClean.toLowerCase() !== titleNorm
                          ? summaryClean
                          : descClean && descClean.toLowerCase() !== titleNorm
                            ? descClean
                            : "";
                      return secondaryText ? (
                        <p className="text-[10px] sm:text-xs text-gray-400 mt-0.5 sm:mt-1 line-clamp-1 sm:line-clamp-2">
                          {secondaryText}
                        </p>
                      ) : null;
                    })()}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-1 gap-2 sm:gap-3">
                  {services.length > 0 ? (
                    services.slice(0, 4).map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => onSelectServiceTab(svc.id)}
                        className="w-full text-left flex items-center justify-between gap-2 sm:gap-3 rounded-xl sm:rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-canvas)]/80 hover:border-violet-500/40 p-2 sm:p-3.5 transition group cursor-pointer"
                      >
                        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                          <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0 group-hover:bg-violet-600 group-hover:text-white transition">
                            <ServiceIcon name={svc.icon} className="w-3.5 h-3.5 sm:w-5 sm:h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-[11px] sm:text-sm font-semibold text-white truncate">
                              {svc.title}
                            </p>
                            <p className="hidden sm:block text-xs text-gray-400 truncate">
                              {svc.tagline}
                            </p>
                          </div>
                        </div>
                        <ArrowRight
                          className="hidden sm:block w-4 h-4 text-gray-400 group-hover:text-violet-300 shrink-0 transition"
                          aria-hidden="true"
                        />
                      </button>
                    ))
                  ) : (
                    <div className="col-span-2 sm:col-span-1 rounded-2xl border border-dashed border-white/15 bg-[#0B0C10]/60 p-8 text-center space-y-2">
                      <Layers className="w-8 h-8 text-violet-400 mx-auto" />
                      <p className="text-sm font-medium text-white">
                        Services Coming Soon
                      </p>
                      <p className="text-xs text-gray-400">
                        Custom IoT systems, websites, video editing, and room design
                        services will appear here shortly.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
