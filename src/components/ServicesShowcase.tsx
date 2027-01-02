"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Eye,
  IndianRupee,
  Film,
  Image as ImageIcon,
  Layers,
  Play,
  Sparkles,
} from "lucide-react";
import { ServiceIcon } from "@/components/ServiceIcon";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { ModalDialog } from "@/components/ModalDialog";
import { useAuth } from "@/context/AuthContext";
import { getAutoResizedImageUrl } from "@/lib/image-resize";
import { getServiceCapabilityGroups } from "@/lib/service-catalog-details";
import { computeServiceBentoLayout } from "@/lib/service-bento-layout";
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
  const [brokenCardMedia, setBrokenCardMedia] = useState<Record<string, boolean>>({});
  const [viewingService, setViewingService] = useState<ServiceItem | null>(null);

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
        className="scroll-mt-12 sm:scroll-mt-14 py-4 sm:py-6 lg:py-8 border-b border-white/[0.06]"
      >
        <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-1.5 sm:gap-2.5 mb-3 sm:mb-4 lg:mb-4">
            <div>
              <span className="text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-400">
                Our Services
              </span>
              <h2 className="mt-0.5 sm:mt-1 font-display text-sm sm:text-lg lg:text-[21.5px] font-bold text-white text-balance">
                Everything We Build Under One Roof
              </h2>
              <p className="mt-0.5 sm:mt-1 max-w-2xl text-[10px] sm:text-xs lg:text-[12.5px] text-gray-300">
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
            <div className="rounded-lg sm:rounded-xl border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] p-6 sm:p-10 text-center space-y-2">
              <Layers className="w-6 h-6 sm:w-8 sm:h-8 text-violet-400 mx-auto" />
              <h3 className="font-display text-sm sm:text-lg font-semibold text-white">
                Services Coming Soon
              </h3>
              <p className="text-xs text-gray-400 max-w-md mx-auto">
                Our service offerings are being updated. Use &ldquo;Hire Us&rdquo; above
                anytime to tell us what you want to build.
              </p>
            </div>
          ) : (
            (() => {
              const bentoLayout = computeServiceBentoLayout(services);
              return (
                <div className={bentoLayout.containerClass}>
                  {services.map((svc) => {
                    const placement = bentoLayout.placements[svc.id] || {
                      gridClass: "lg:col-span-2",
                      layoutMode: "stacked" as const,
                      effectiveSpan: "standard" as const,
                      previewClass: "col-span-2",
                    };
                    const isHorizontal = placement.layoutMode === "horizontal";
                    const isTall = placement.layoutMode === "tall";
                    const isNarrowHorizontal =
                      isHorizontal &&
                      services.length === 4 &&
                      services.filter((s) => s.bentoSpan === "tall").length === 2;

                    const isSelected = activeService?.id === svc.id;
                    const matchingProjects = projects.filter(
                      (p) =>
                        p.serviceId === svc.id ||
                        (p.category || "").toLowerCase() === (svc.category || "").toLowerCase()
                    ).length;

                    const servicePhotos = collectServiceImages(svc);
                    const cardImageUrl =
                      servicePhotos.find((u) => !brokenCardMedia[u]) || "";
                    const hasCardVideo =
                      !cardImageUrl &&
                      svc.mediaType === "video" &&
                      Boolean(svc.mediaUrl) &&
                      !brokenCardMedia[svc.mediaUrl];
                    const hasCardMedia = Boolean(cardImageUrl || hasCardVideo);

                    const renderHeader = () => (
                      <div className="relative flex items-center justify-between gap-1 lg:gap-2 min-w-0">
                        <div className="w-5 h-5 sm:w-6 sm:h-6 lg:w-7 lg:h-7 rounded-md lg:rounded-lg bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 group-hover:bg-violet-600 group-hover:text-white transition shrink-0">
                          <ServiceIcon name={svc.icon} className="w-3 h-3 lg:w-3.5 lg:h-3.5" />
                        </div>
                        <span className="rounded-md border border-[var(--of-hairline)] bg-[var(--of-surface-2)] px-1.5 py-0.5 lg:px-2 lg:py-0.5 text-[8px] lg:text-[9.5px] font-mono text-gray-300 truncate max-w-[88px] sm:max-w-[110px] lg:max-w-[140px]">
                          {svc.category}
                        </span>
                      </div>
                    );

                    const renderMedia = (frameClass: string, maxTransform: number) =>
                      hasCardMedia ? (
                        <div
                          className={`relative overflow-hidden rounded-md border border-[var(--of-hairline)] bg-[#06070A] ${frameClass}`}
                        >
                          {hasCardVideo ? (
                            <>
                              <video
                                src={svc.mediaUrl}
                                muted
                                loop
                                playsInline
                                preload="metadata"
                                onError={() =>
                                  setBrokenCardMedia((prev) => ({
                                    ...prev,
                                    [svc.mediaUrl]: true,
                                  }))
                                }
                                className="absolute inset-0.5 w-[calc(100%-0.25rem)] h-[calc(100%-0.25rem)] object-contain group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 transition duration-500"
                              />
                              <span className="pointer-events-none absolute right-1 top-1 inline-flex items-center gap-0.5 rounded bg-black/80 border border-white/15 px-1 py-0.5 text-[7px] font-semibold text-white">
                                <Play
                                  className="w-2 h-2 text-violet-400 fill-violet-400"
                                  aria-hidden="true"
                                />
                                Video
                              </span>
                            </>
                          ) : (
                            <>
                              <img
                                src={getAutoResizedImageUrl(cardImageUrl, maxTransform)}
                                alt={svc.title}
                                loading="lazy"
                                decoding="async"
                                onError={() =>
                                  setBrokenCardMedia((prev) => ({
                                    ...prev,
                                    [cardImageUrl]: true,
                                  }))
                                }
                                className="absolute inset-0.5 w-[calc(100%-0.25rem)] h-[calc(100%-0.25rem)] object-contain group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 transition duration-500"
                              />
                              {servicePhotos.length > 1 && (
                                <span className="pointer-events-none absolute right-1 bottom-1 inline-flex items-center gap-0.5 rounded bg-[#0b0c10]/85 border border-white/15 px-1 py-0.5 text-[7px] font-medium text-gray-200">
                                  <ImageIcon className="w-2 h-2 text-violet-300" aria-hidden="true" />
                                  {servicePhotos.length}
                                </span>
                              )}
                            </>
                          )}
                        </div>
                      ) : (
                        <div
                          className={`relative rounded-md border border-[var(--of-hairline)] bg-[#06070A] flex items-center justify-center text-violet-400/70 ${frameClass}`}
                        >
                          <ServiceIcon name={svc.icon} className="w-5 h-5" />
                        </div>
                      );

                    const renderCopy = (grow = false) => (
                      <div className={`relative space-y-0.5 lg:space-y-1.5 min-w-0 ${grow ? "flex-1" : "shrink-0"}`}>
                        <h3
                          className={`font-display text-[10px] sm:text-[11px] lg:text-[13px] font-bold text-white group-hover:text-violet-200 transition leading-tight lg:leading-snug ${
                            isTall ? "line-clamp-2 lg:line-clamp-3" : "line-clamp-2"
                          }`}
                        >
                          {svc.title}
                        </h3>
                        <p
                          className={`text-[9px] sm:text-[10px] lg:text-[10.5px] text-gray-400 leading-snug lg:leading-relaxed ${
                            isTall ? "line-clamp-1 lg:line-clamp-4" : "line-clamp-1 lg:line-clamp-3"
                          }`}
                        >
                          {svc.tagline}
                        </p>
                      </div>
                    );

                    const renderFooter = () => (
                      <div className="relative mt-auto pt-1 lg:pt-1.5 border-t border-[var(--of-hairline)] flex items-center justify-between gap-1 lg:gap-1.5 text-[9px] sm:text-[10px] lg:text-[10.5px] text-gray-400">
                        <span className="truncate font-semibold text-white/90 sm:font-medium sm:text-gray-200">
                          {svc.startingPrice || "Custom"}
                        </span>
                        <span className="inline-flex items-center gap-0.5 lg:gap-1 text-violet-300 font-medium shrink-0">
                          <span className="hidden sm:inline">
                            {matchingProjects > 0
                              ? `${matchingProjects} Work${matchingProjects > 1 ? "s" : ""}`
                              : "View"}
                          </span>
                          <span className="sm:hidden">View</span>
                          <ArrowUpRight className="w-2.5 h-2.5 lg:w-3.5 lg:h-3.5" aria-hidden="true" />
                        </span>
                      </div>
                    );

                    const cardBaseClass = `${placement.gridClass} group relative w-full min-w-0 h-full overflow-hidden rounded-lg lg:rounded-xl border text-left p-1.5 sm:p-2 lg:p-3 transition duration-200 motion-reduce:transition-none cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.03)] ${
                      isSelected
                        ? "border-violet-500/75 bg-[var(--of-surface-2)] shadow-[0_0_16px_rgba(124,58,237,0.18)]"
                        : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:border-[var(--of-hairline-strong)] hover:bg-[var(--of-surface-2)] hover:shadow-[0_10px_24px_rgba(0,0,0,0.4)]"
                    }`;

                    return (
                      <button
                        key={svc.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleBentoClick(svc.id)}
                        className={
                          isHorizontal
                            ? `${cardBaseClass} flex flex-col justify-between gap-1.5 lg:grid lg:grid-cols-12 lg:gap-3 lg:items-stretch`
                            : `${cardBaseClass} flex flex-col justify-between gap-1.5 lg:gap-2`
                        }
                      >
                        <div className="pointer-events-none absolute -right-10 -top-10 h-20 w-20 rounded-full bg-violet-600/10 blur-2xl group-hover:bg-violet-600/20 transition" />

                        {isHorizontal ? (
                          <>
                            <div
                              className={`flex flex-col justify-between gap-1.5 lg:gap-2.5 flex-1 min-w-0 w-full ${
                                isNarrowHorizontal ? "lg:col-span-7" : "lg:col-span-6"
                              }`}
                            >
                              {renderHeader()}
                              <div className="lg:hidden shrink-0 w-full">
                                {renderMedia("w-full aspect-[4/3]", 640)}
                              </div>
                              <div className="space-y-1.5 shrink-0 lg:flex-1 lg:flex lg:flex-col lg:justify-between min-w-0">
                                {renderCopy(false)}
                                {renderFooter()}
                              </div>
                            </div>
                            <div
                              className={`hidden lg:flex min-w-0 ${
                                isNarrowHorizontal ? "lg:col-span-5" : "lg:col-span-6"
                              }`}
                            >
                              {renderMedia(
                                isNarrowHorizontal
                                  ? "w-full h-full min-h-[148px]"
                                  : "w-full h-full min-h-[170px]",
                                isNarrowHorizontal ? 600 : 760
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="shrink-0 w-full min-w-0">
                              {renderHeader()}
                            </div>
                            <div
                              className={
                                isTall
                                  ? "w-full shrink-0 lg:flex-1 lg:flex lg:flex-col lg:justify-center lg:min-h-0"
                                  : "w-full shrink-0 lg:flex-1 lg:flex lg:items-center lg:justify-center lg:py-1"
                              }
                            >
                              {renderMedia(
                                isTall
                                  ? "w-full aspect-[4/3] lg:flex-1 lg:aspect-auto lg:min-h-[235px]"
                                  : "w-full aspect-[4/3] lg:my-auto",
                                isTall ? 720 : 640
                              )}
                            </div>
                            <div className="space-y-1.5 shrink-0 w-full min-w-0">
                              {renderCopy(false)}
                              {renderFooter()}
                            </div>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })()
          )}
        </div>
      </section>

      {/* 2. DYNAMIC TABBED SERVICE DEEP-DIVE */}
      {services.length > 0 && activeService && (
        <section
          id="service-tabs"
          className="scroll-mt-12 sm:scroll-mt-14 py-4 sm:py-6 lg:py-7 border-b border-[var(--of-hairline)] bg-[var(--of-surface-1)]/60"
        >
          <div className="mx-auto max-w-6xl px-3.5 sm:px-5 lg:px-6">
            <div className="mb-2.5 sm:mb-4">
              <span className="text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-400">
                Service Details
              </span>
              <h2 className="mt-0.5 sm:mt-1 font-display text-sm sm:text-lg lg:text-xl font-bold text-white text-balance">
                Explore Each Service in Detail
              </h2>
            </div>

            {/* Dynamic Tab Bar */}
            <div
              role="tablist"
              aria-label="Dynamic services tabs"
              className={
                services.length <= 4
                  ? "grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-1.5 sm:gap-2 mb-2.5 sm:mb-4"
                  : "flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x pb-1.5 px-0.5 mb-2.5 sm:mb-4"
              }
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
                    className={`inline-flex items-center justify-center sm:justify-start gap-1.5 min-w-0 min-h-[32px] px-2.5 py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold border transition cursor-pointer ${
                      services.length <= 4 ? "w-full sm:w-auto" : "whitespace-nowrap shrink-0 snap-start"
                    } ${
                      active
                        ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_16px_rgba(124,58,237,0.35)]"
                        : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:text-white hover:bg-[var(--of-surface-2)] hover:border-[var(--of-hairline-strong)]"
                    }`}
                  >
                    <ServiceIcon name={svc.icon} className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                    <span className="truncate">{svc.title}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            <div
              id="service-tabpanel"
              role="tabpanel"
              aria-labelledby={`service-tab-${activeService.id}`}
              className="rounded-lg sm:rounded-xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] shadow-[0_12px_28px_-18px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.04)] p-2 sm:p-4 lg:p-5 grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-4 items-center"
            >
              <div className="lg:col-span-7 space-y-1.5 sm:space-y-3.5">
                <div className="flex flex-wrap items-center gap-1 sm:gap-3">
                  <span className="inline-flex items-center gap-1 rounded-full bg-violet-600/20 border border-violet-500/40 px-2 py-0.5 sm:px-3 sm:py-1 text-[9px] sm:text-xs font-semibold text-violet-200">
                    <Sparkles className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    {activeService.category}
                  </span>
                  {activeService.turnaround && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 sm:px-3 sm:py-1 text-[9px] sm:text-xs text-gray-300">
                      <Clock className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-violet-400" aria-hidden="true" />
                      {activeService.turnaround}
                    </span>
                  )}
                  {activeService.startingPrice && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 sm:px-3 sm:py-1 text-[9px] sm:text-xs text-gray-300 tabular-nums">
                      <IndianRupee className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-violet-400" aria-hidden="true" />
                      {activeService.startingPrice}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="font-display text-xs sm:text-xl font-bold text-white leading-snug">
                    {activeService.title}
                  </h3>
                  <p className="mt-0.5 sm:mt-2 text-[10px] sm:text-sm text-gray-300 leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none whitespace-pre-line">
                    {activeService.description}
                  </p>
                </div>

                {activeService.deliverables && activeService.deliverables.length > 0 && (
                  <div className="hidden sm:block">
                    <p className="text-[8.5px] sm:text-[10px] font-mono uppercase tracking-wider text-gray-400 mb-1 sm:mb-2">
                      Core Deliverables
                    </p>
                    <div className="grid grid-cols-2 gap-1 sm:gap-2">
                      {activeService.deliverables.map((item, index) => (
                        <div
                          key={`${activeService.id}-deliv-${index}`}
                          className="flex items-start gap-1 sm:gap-2 rounded-md sm:rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-2)]/80 px-2 py-1 sm:px-3 sm:py-1.5 text-[9px] sm:text-xs text-gray-200 min-w-0"
                        >
                          <CheckCircle2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span className="leading-snug break-words">{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-0.5 flex flex-wrap gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingService(activeService)}
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-violet-400/50 bg-violet-500/15 hover:bg-violet-500/25 text-[10px] sm:text-xs font-semibold text-violet-100 transition cursor-pointer"
                  >
                    <Eye className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                    <span>View</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onHireForService(activeService.id)}
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-violet-600 hover:bg-violet-500 text-[10px] sm:text-xs font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.4)] transition cursor-pointer"
                  >
                    <span className="truncate">Hire {activeService.category}</span>
                    <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  </button>
                  <a
                    href="#portfolio"
                    className="inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-white/15 hover:bg-white/[0.05] text-[10px] sm:text-xs font-medium text-gray-200 transition"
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
                      <div className="rounded-xl sm:rounded-2xl border border-white/10 bg-gradient-to-br from-[#151824] to-[#0B0C10] p-3.5 sm:p-6 aspect-[16/9] sm:aspect-[4/3] flex flex-col justify-between">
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

                      <div className="overflow-hidden rounded-lg border border-[var(--of-hairline)] bg-[#06070A] flex items-center justify-center">
                        {showVideo ? (
                          <video
                            key={activeService.mediaUrl}
                            src={activeService.mediaUrl}
                            controls
                            muted
                            playsInline
                            className="w-full h-auto max-h-[220px] sm:max-h-[240px] object-contain"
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
                            imgClassName="max-h-[220px] sm:max-h-[240px]"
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
                              className={`w-11 h-8 sm:w-14 sm:h-10 rounded-md sm:rounded-lg overflow-hidden border bg-[#06070A] flex items-center justify-center transition shrink-0 cursor-pointer ${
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

      {/* Full Service Capabilities Modal ("View" button) */}
      <ModalDialog
        open={Boolean(viewingService)}
        onClose={() => setViewingService(null)}
        titleId="service-view-modal-title"
        closeLabel="Close service details dialog"
        maxWidthClass="max-w-3xl"
      >
        {viewingService && (() => {
          const capabilityGroups = getServiceCapabilityGroups(viewingService);
          return (
            <div className="space-y-5">
              <div className="pr-10 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/20 border border-violet-500/40 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200">
                    <ServiceIcon name={viewingService.icon} className="w-3.5 h-3.5" />
                    {viewingService.category}
                  </span>
                  {viewingService.startingPrice && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-gray-200 tabular-nums">
                      <IndianRupee className="w-3 h-3 text-violet-400" aria-hidden="true" />
                      {viewingService.startingPrice}
                    </span>
                  )}
                  {viewingService.turnaround && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-gray-200">
                      <Clock className="w-3 h-3 text-violet-400" aria-hidden="true" />
                      {viewingService.turnaround}
                    </span>
                  )}
                </div>
                <h3
                  id="service-view-modal-title"
                  className="font-display text-xl sm:text-2xl font-bold text-white"
                >
                  Everything We Provide in {viewingService.title}
                </h3>
                <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
                  {viewingService.tagline}
                </p>
              </div>

              {capabilityGroups.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {capabilityGroups.map((group) => (
                    <div
                      key={group.title}
                      className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-2.5"
                    >
                      <h4 className="text-xs sm:text-sm font-bold text-violet-200">
                        {group.title}
                      </h4>
                      <ul className="space-y-1.5">
                        {group.items.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs text-gray-200"
                          >
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span className="leading-snug">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 text-xs sm:text-sm text-gray-200 leading-relaxed whitespace-pre-line">
                  {viewingService.description || viewingService.tagline}
                </div>
              )}

              {viewingService.deliverables && viewingService.deliverables.length > 0 && (
                <div className="rounded-2xl border border-violet-500/25 bg-violet-600/10 p-4 space-y-2">
                  <h4 className="text-[11px] font-mono uppercase tracking-wider text-violet-200">
                    Included Deliverables
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {viewingService.deliverables.map((item, idx) => (
                      <div
                        key={`${viewingService.id}-modal-deliv-${idx}`}
                        className="flex items-start gap-2 text-xs text-gray-100"
                      >
                        <CheckCircle2
                          className="w-3.5 h-3.5 text-violet-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-white/[0.08] flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                <p className="text-[11px] text-gray-400">
                  Need something custom inside {viewingService.category}? Click Hire to tell us.
                </p>
                <div className="flex flex-col-reverse sm:flex-row gap-2">
                  <button
                    type="button"
                    onClick={() => setViewingService(null)}
                    className="inline-flex items-center justify-center px-4 py-2 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-gray-200 transition cursor-pointer"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const targetId = viewingService.id;
                      setViewingService(null);
                      onHireForService(targetId);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Hire {viewingService.category}
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </ModalDialog>
    </>
  );
}
