"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  DollarSign,
  Film,
  Image as ImageIcon,
  Layers,
  Sparkles,
} from "lucide-react";
import { ServiceIcon } from "@/components/ServiceIcon";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { useAuth } from "@/context/AuthContext";
import { getAutoResizedImageUrl } from "@/lib/image-resize";
import { collectServiceImages } from "@/lib/validation-core";
import type { ProjectItem, ServiceItem } from "@/types/domain";

interface ServicesShowcaseProps {
  services: ServiceItem[];
  projects: ProjectItem[];
  activeServiceId: string;
  onSelectService: (serviceId: string) => void;
  onHireForService: (serviceId: string) => void;
}

export function ServicesShowcase({
  services,
  projects,
  activeServiceId,
  onSelectService,
  onHireForService,
}: ServicesShowcaseProps) {
  const { user } = useAuth();
  const activeService =
    services.find((s) => s.id === activeServiceId) || services[0] || null;
  const [activePhotoIndex, setActivePhotoIndex] = useState(0);
  const [mediaViewMode, setMediaViewMode] = useState<"video" | "photos">("photos");

  useEffect(() => {
    setActivePhotoIndex(0);
    if (activeService?.mediaType === "video" && activeService?.mediaUrl) {
      setMediaViewMode("video");
    } else {
      setMediaViewMode("photos");
    }
  }, [activeService?.id, activeService?.mediaType, activeService?.mediaUrl]);

  function handleBentoClick(serviceId: string) {
    onSelectService(serviceId);
    const el = document.getElementById("service-tabs");
    if (el) {
      const reduceMotion = window.matchMedia(
        "(prefers-reduced-motion: reduce)"
      ).matches;
      el.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "start",
      });
    }
  }

  return (
    <>
      {/* 1. BENTO-GRID OVERVIEW */}
      <section
        id="services"
        className="scroll-mt-12 sm:scroll-mt-14 py-5 sm:py-9 lg:py-11 border-b border-white/[0.06]"
      >
        <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-2 sm:gap-3 mb-3.5 sm:mb-6">
            <div>
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-violet-400">
                Our Services
              </span>
              <h2 className="mt-1 sm:mt-1.5 font-display text-base sm:text-xl lg:text-2xl font-bold text-white text-balance">
                Everything We Build Under One Roof
              </h2>
              <p className="mt-1 sm:mt-2 max-w-2xl text-[11px] sm:text-base text-gray-300">
                Tap any service below to view what is included, pricing, and delivery time.
              </p>
            </div>
            {user?.role === "admin" && (
              <Link
                href="/admin?tab=services"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-violet-500/40 bg-violet-500/10 text-[11px] sm:text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition self-start"
              >
                Manage Services
                <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>

          {services.length === 0 ? (
            <div className="rounded-2xl sm:rounded-3xl border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] p-8 sm:p-12 text-center space-y-2.5 sm:space-y-3">
              <Layers className="w-7 h-7 sm:w-9 sm:h-9 text-violet-400 mx-auto" />
              <h3 className="font-display text-base sm:text-xl font-semibold text-white">
                Services Coming Soon
              </h3>
              <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                Our service offerings are being updated. Use &ldquo;Hire Us&rdquo; above
                anytime to tell us what you want to build.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-6 auto-rows-[minmax(108px,auto)] sm:auto-rows-[minmax(136px,auto)] gap-2 sm:gap-3">
              {services.map((svc) => {
                const spanClass =
                  svc.bentoSpan === "wide"
                    ? "col-span-2 lg:col-span-4"
                    : svc.bentoSpan === "tall"
                      ? "col-span-1 lg:col-span-2 lg:row-span-2"
                      : "col-span-1 lg:col-span-2";

                const isSelected = activeService?.id === svc.id;
                const matchingProjects = projects.filter(
                  (p) =>
                    p.serviceId === svc.id ||
                    (p.category || "").toLowerCase() === (svc.category || "").toLowerCase()
                ).length;

                return (
                  <button
                    key={svc.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleBentoClick(svc.id)}
                    className={`${spanClass} group relative overflow-hidden rounded-xl sm:rounded-2xl border text-left p-2.5 sm:p-4 flex flex-col justify-between transition duration-200 motion-reduce:transition-none cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] ${
                      isSelected
                        ? "border-violet-500/70 bg-[var(--of-surface-2)] shadow-[0_0_24px_rgba(124,58,237,0.18)]"
                        : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:border-white/25 hover:bg-[var(--of-surface-2)] hover:shadow-[0_14px_38px_rgba(0,0,0,0.45)]"
                    }`}
                  >
                    <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-violet-600/10 blur-2xl group-hover:bg-violet-600/20 transition" />

                    <div className="relative flex items-start justify-between gap-2 sm:gap-4">
                      <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 group-hover:bg-violet-600 group-hover:text-white transition shrink-0">
                        <ServiceIcon name={svc.icon} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </div>
                      <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 sm:px-3 sm:py-1 text-[9px] sm:text-[11px] font-mono text-gray-300 truncate max-w-[90px] sm:max-w-none">
                        {svc.category}
                      </span>
                    </div>

                    <div className="relative mt-2 sm:mt-3.5 space-y-0.5 sm:space-y-1">
                      <h3 className="font-display text-[11px] sm:text-sm lg:text-base font-bold text-white group-hover:text-violet-200 transition line-clamp-2">
                        {svc.title}
                      </h3>
                      <p className="text-[10px] sm:text-xs text-gray-400 leading-snug sm:leading-relaxed line-clamp-2">
                        {svc.tagline}
                      </p>
                    </div>

                    <div className="relative mt-2.5 sm:mt-6 pt-2 sm:pt-4 border-t border-[var(--of-hairline)] flex items-center justify-between gap-1 text-[10px] sm:text-xs text-gray-400">
                      <span className="truncate font-semibold text-white/90 sm:font-normal sm:text-gray-400">
                        {svc.startingPrice || "Custom"}
                      </span>
                      <span className="inline-flex items-center gap-0.5 sm:gap-1 text-violet-300 font-medium shrink-0">
                        <span className="hidden sm:inline">
                          {matchingProjects > 0
                            ? `${matchingProjects} Showcase${matchingProjects > 1 ? "s" : ""}`
                            : "Inspect Track"}
                        </span>
                        <span className="sm:hidden">View</span>
                        <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* 2. DYNAMIC TABBED SERVICE DEEP-DIVE */}
      {services.length > 0 && activeService && (
        <section
          id="service-tabs"
          className="scroll-mt-12 sm:scroll-mt-14 py-5 sm:py-9 lg:py-11 border-b border-[var(--of-hairline)] bg-[var(--of-surface-1)]/60"
        >
          <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
            <div className="mb-3 sm:mb-8">
              <span className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-violet-400">
                Service Details
              </span>
              <h2 className="mt-1 sm:mt-1.5 font-display text-base sm:text-xl lg:text-2xl font-bold text-white text-balance">
                Explore Each Service in Detail
              </h2>
            </div>

            {/* Dynamic Tab Bar */}
            <div
              role="tablist"
              aria-label="Dynamic services tabs"
              className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar snap-x pb-2 -mx-3 px-3 sm:mx-0 sm:px-0 mb-3.5 sm:mb-8"
            >
              {services.map((svc, idx) => {
                const active = svc.id === activeService.id;
                return (
                  <button
                    key={svc.id}
                    id={`service-tab-${svc.id}`}
                    role="tab"
                    aria-selected={active}
                    aria-controls="service-tabpanel"
                    tabIndex={active ? 0 : -1}
                    type="button"
                    onClick={() => onSelectService(svc.id)}
                    onKeyDown={(e) => {
                      let nextSvc: ServiceItem | undefined;
                      if (e.key === "ArrowRight") {
                        e.preventDefault();
                        nextSvc = services[(idx + 1) % services.length];
                      } else if (e.key === "ArrowLeft") {
                        e.preventDefault();
                        nextSvc =
                          services[(idx - 1 + services.length) % services.length];
                      } else if (e.key === "Home") {
                        e.preventDefault();
                        nextSvc = services[0];
                      } else if (e.key === "End") {
                        e.preventDefault();
                        nextSvc = services[services.length - 1];
                      }
                      if (nextSvc) {
                        onSelectService(nextSvc.id);
                        const targetId = `service-tab-${nextSvc.id}`;
                        window.requestAnimationFrame(() => {
                          document.getElementById(targetId)?.focus();
                        });
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 snap-start min-h-[32px] sm:min-h-[34px] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg sm:rounded-xl text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
                      active
                        ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_20px_rgba(124,58,237,0.4)]"
                        : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:text-white hover:bg-[var(--of-surface-2)] hover:border-[var(--of-hairline-strong)]"
                    }`}
                  >
                    <ServiceIcon name={svc.icon} className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    {svc.title}
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            <div
              id="service-tabpanel"
              role="tabpanel"
              aria-labelledby={`service-tab-${activeService.id}`}
              className="rounded-xl sm:rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] shadow-[0_18px_42px_-24px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.04)] p-3 sm:p-5 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-center"
            >
              <div className="lg:col-span-7 space-y-3.5 sm:space-y-6">
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/20 border border-violet-500/40 px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-xs font-semibold text-violet-200">
                    <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    {activeService.category}
                  </span>
                  {activeService.turnaround && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-xs text-gray-300">
                      <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-violet-400" aria-hidden="true" />
                      {activeService.turnaround}
                    </span>
                  )}
                  {activeService.startingPrice && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-0.5 sm:px-3 sm:py-1 text-[10px] sm:text-xs text-gray-300 tabular-nums">
                      <DollarSign className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-violet-400" aria-hidden="true" />
                      {activeService.startingPrice}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="font-display text-sm sm:text-xl font-bold text-white">
                    {activeService.title}
                  </h3>
                  <p className="mt-1 sm:mt-2 text-[11px] sm:text-sm text-gray-300 leading-relaxed whitespace-pre-line">
                    {activeService.description}
                  </p>
                </div>

                {activeService.deliverables && activeService.deliverables.length > 0 && (
                  <div>
                    <p className="text-[10px] sm:text-xs font-mono uppercase tracking-wider text-gray-400 mb-2 sm:mb-3">
                      Core Deliverables
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
                      {activeService.deliverables.map((item, index) => (
                        <div
                          key={`${activeService.id}-deliv-${index}`}
                          className="flex items-start gap-1.5 sm:gap-2.5 rounded-lg sm:rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface-2)]/80 px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-[11px] sm:text-sm text-gray-200"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="leading-snug">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-1 grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onHireForService(activeService.id)}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:px-5 sm:py-3 rounded-xl sm:rounded-2xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.45)] transition cursor-pointer"
                  >
                    <span className="truncate">Hire {activeService.category}</span>
                    <ArrowUpRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                  </button>
                  <a
                    href="#portfolio"
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 sm:px-5 sm:py-3 rounded-xl sm:rounded-2xl border border-white/15 hover:bg-white/[0.05] text-xs sm:text-sm font-medium text-gray-200 transition"
                  >
                    Related Work
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5">
                {(() => {
                  const servicePhotos = collectServiceImages(activeService);
                  const hasVideo =
                    activeService.mediaType === "video" && Boolean(activeService.mediaUrl);
                  const safePhotoIdx =
                    servicePhotos.length > 0
                      ? Math.min(activePhotoIndex, servicePhotos.length - 1)
                      : 0;
                  const showVideo = hasVideo && (mediaViewMode === "video" || servicePhotos.length === 0);

                  if (!hasVideo && servicePhotos.length === 0) {
                    return (
                      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#151824] to-[#0B0C10] p-6 aspect-[4/3] flex flex-col justify-between">
                        <div className="w-12 h-12 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300">
                          <ServiceIcon name={activeService.icon} className="w-6 h-6" />
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-xs font-semibold uppercase tracking-wider text-violet-300">
                            {activeService.category}
                          </p>
                          <p className="font-display text-lg font-bold text-white">
                            {activeService.tagline}
                          </p>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div className="space-y-2.5">
                      {hasVideo && servicePhotos.length > 0 && (
                        <div className="inline-flex rounded-lg border border-white/10 bg-[#0B0C10] p-1 gap-1">
                          <button
                            type="button"
                            aria-pressed={mediaViewMode === "video"}
                            onClick={() => setMediaViewMode("video")}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                              mediaViewMode === "video"
                                ? "bg-violet-600 text-white"
                                : "text-gray-400 hover:text-white"
                            }`}
                          >
                            <Film className="w-3 h-3" aria-hidden="true" />
                            Video
                          </button>
                          <button
                            type="button"
                            aria-pressed={mediaViewMode === "photos"}
                            onClick={() => setMediaViewMode("photos")}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer ${
                              mediaViewMode === "photos"
                                ? "bg-violet-600 text-white"
                                : "text-gray-400 hover:text-white"
                            }`}
                          >
                            <ImageIcon className="w-3 h-3" aria-hidden="true" />
                            Photos ({servicePhotos.length})
                          </button>
                        </div>
                      )}

                      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#06070A] flex items-center justify-center">
                        {showVideo ? (
                          <video
                            key={activeService.mediaUrl}
                            src={activeService.mediaUrl}
                            controls
                            muted
                            playsInline
                            className="w-full h-auto max-h-[220px] sm:max-h-[270px] object-contain"
                          />
                        ) : (
                          <AutoResizeImage
                            src={servicePhotos[safePhotoIdx]}
                            alt={activeService.title}
                            caption={
                              servicePhotos.length > 1
                                ? `${activeService.category} · Photo ${safePhotoIdx + 1} of ${servicePhotos.length}`
                                : activeService.tagline
                            }
                            gallery={servicePhotos.map((url, idx) => ({
                              url,
                              title: activeService.title,
                              caption:
                                servicePhotos.length > 1
                                  ? `${activeService.category} · Photo ${idx + 1} of ${servicePhotos.length}`
                                  : activeService.tagline,
                            }))}
                            galleryIndex={safePhotoIdx}
                            fitMode="fluid"
                            containerClassName="w-full"
                            imgClassName="max-h-[220px] sm:max-h-[270px]"
                            expandButtonPosition="top-right"
                          />
                        )}
                      </div>

                      {!showVideo && servicePhotos.length > 1 && (
                        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                          {servicePhotos.map((photoUrl, idx) => (
                            <button
                              key={`${photoUrl}-${idx}`}
                              type="button"
                              aria-label={`View service photo ${idx + 1}`}
                              aria-pressed={idx === safePhotoIdx}
                              onClick={() => setActivePhotoIndex(idx)}
                              className={`w-14 h-10 rounded-lg overflow-hidden border bg-[#06070A] flex items-center justify-center transition shrink-0 cursor-pointer ${
                                idx === safePhotoIdx
                                  ? "border-violet-500 ring-1 ring-violet-500/50"
                                  : "border-white/10 opacity-70 hover:opacity-100"
                              }`}
                            >
                              <img
                                src={getAutoResizedImageUrl(photoUrl, 240)}
                                alt={`${activeService.title} ${idx + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
