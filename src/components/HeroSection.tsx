"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Layers, Shield, Sparkles, Star } from "lucide-react";
import { ServiceIcon } from "@/components/ServiceIcon";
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

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-12 sm:pt-14 sm:pb-20 lg:pt-24 lg:pb-28">
        {needsSetup && (
          <div className="mb-10 rounded-2xl border border-violet-500/30 bg-violet-600/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm text-violet-200">
              <Shield className="w-4 h-4 text-violet-400 shrink-0" />
              <span>
                First-time setup ready: claim your primary Admin account and add or seed
                services directly into Firestore.
              </span>
            </div>
            <Link
              href="/setup"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition"
            >
              Open Setup Wizard
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Asymmetric Left Column (7 cols) */}
          <div className="lg:col-span-7 space-y-5 sm:space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3.5 sm:px-4 py-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-violet-300">
              <span
                className="h-2 w-2 rounded-full bg-violet-400 animate-pulse motion-reduce:animate-none shrink-0"
                aria-hidden="true"
              />
              {settings.heroBadge}
            </div>

            <h1 className="font-display text-[clamp(1.9rem,6.8vw,3.75rem)] font-extrabold tracking-tight text-white leading-[1.08] text-balance">
              {settings.heroHeadline}
            </h1>

            <p className="max-w-2xl text-sm sm:text-lg text-gray-400 leading-relaxed">
              {settings.heroSubheadline}
            </p>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4 pt-1">
              <button
                type="button"
                onClick={onOpenHireUs}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-sm sm:text-base font-semibold text-white shadow-[0_0_32px_rgba(124,58,237,0.5)] transition cursor-pointer"
              >
                Hire Us — Start a Project
                <ArrowUpRight className="w-4 h-4" />
              </button>
              <a
                href="#service-tabs"
                className="inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-3.5 rounded-2xl border border-white/15 bg-white/[0.03] hover:bg-white/[0.08] text-sm sm:text-base font-medium text-gray-200 transition"
              >
                Explore Services
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            {/* Live Dynamic Telemetry Strip */}
            <div className="grid grid-cols-3 gap-2.5 sm:gap-4 pt-4 border-t border-white/[0.08] max-w-xl">
              <div>
                <p className="font-display text-xl sm:text-3xl font-bold text-white tabular-nums">
                  {stats.activeServices}
                </p>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  Live Service Tracks
                </p>
              </div>
              <div>
                <p className="font-display text-xl sm:text-3xl font-bold text-white tabular-nums">
                  {stats.projectsDelivered}
                </p>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  Showcased Builds
                </p>
              </div>
              <div>
                <p className="font-display text-xl sm:text-3xl font-bold text-white tabular-nums flex items-center gap-1 sm:gap-1.5">
                  {stats.reviewCount > 0 ? stats.averageRating : "—"}
                  <Star
                    className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-400 fill-amber-400"
                    aria-hidden="true"
                  />
                </p>
                <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5 leading-tight">
                  {stats.reviewCount > 0
                    ? `${stats.reviewCount} Verified Reviews`
                    : "Client Verified"}
                </p>
              </div>
            </div>
          </div>

          {/* Asymmetric Right Column (5 cols) */}
          <div className="lg:col-span-5">
            <div className="relative rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A]/90 p-4 sm:p-6 shadow-[0_25px_70px_rgba(0,0,0,0.65)]">
              <div className="flex items-center justify-between border-b border-white/[0.07] pb-4 mb-4">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-violet-400" />
                  <span className="text-xs font-mono uppercase tracking-wider text-gray-300">
                    {settings.heroMediaUrl
                      ? "Studio Reel"
                      : featuredProject
                        ? "Featured Build"
                        : "Dynamic Capability Matrix"}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-violet-300 bg-violet-500/15 border border-violet-500/30 px-2.5 py-0.5 rounded-full">
                  LIVE DB
                </span>
              </div>

              {settings.heroMediaUrl ? (
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-[4/3]">
                  {settings.heroMediaType === "video" ? (
                    <video
                      src={settings.heroMediaUrl}
                      autoPlay
                      muted
                      loop
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <img
                      src={settings.heroMediaUrl}
                      alt={settings.brandName}
                      fetchPriority="high"
                      decoding="async"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              ) : featuredProject && featuredProject.media?.[0]?.url ? (
                <div className="space-y-4">
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-[16/10]">
                    {featuredProject.media[0].type === "video" ? (
                      <video
                        src={featuredProject.media[0].url}
                        autoPlay
                        muted
                        loop
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={featuredProject.media[0].url}
                        alt={featuredProject.title}
                        fetchPriority="high"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div>
                    <span className="text-[11px] uppercase tracking-wider text-violet-300 font-semibold">
                      {featuredProject.category}
                    </span>
                    <h3 className="font-display text-lg font-bold text-white mt-0.5">
                      {featuredProject.title}
                    </h3>
                    <p className="text-xs text-gray-400 mt-1 line-clamp-2">
                      {featuredProject.summary}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {services.length > 0 ? (
                    services.slice(0, 4).map((svc) => (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => onSelectServiceTab(svc.id)}
                        className="w-full text-left flex items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#0B0C10]/80 hover:border-violet-500/40 p-3.5 transition group cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0 group-hover:bg-violet-600 group-hover:text-white transition">
                            <ServiceIcon name={svc.icon} className="w-5 h-5" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {svc.title}
                            </p>
                            <p className="text-xs text-gray-400 truncate">
                              {svc.tagline}
                            </p>
                          </div>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-gray-400 group-hover:text-violet-300 shrink-0 transition"
                          aria-hidden="true"
                        />
                      </button>
                    ))
                  ) : (
                    <div className="rounded-2xl border border-dashed border-white/15 bg-[#0B0C10]/60 p-8 text-center space-y-2">
                      <Layers className="w-8 h-8 text-violet-400 mx-auto" />
                      <p className="text-sm font-medium text-white">
                        Services Load Dynamically from Firestore
                      </p>
                      <p className="text-xs text-gray-400">
                        Sign in as an Admin to add IoT, Web Dev, Video Editing, Room
                        Decoration, or any custom service.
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
