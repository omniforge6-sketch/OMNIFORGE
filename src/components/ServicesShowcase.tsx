"use client";

import React from "react";
import Link from "next/link";
import { ArrowUpRight, CheckCircle2, Clock, DollarSign, Layers, Sparkles } from "lucide-react";
import { ServiceIcon } from "@/components/ServiceIcon";
import { useAuth } from "@/context/AuthContext";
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

  function handleBentoClick(serviceId: string) {
    onSelectService(serviceId);
    const el = document.getElementById("service-tabs");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <>
      {/* 1. BENTO-GRID OVERVIEW */}
      <section
        id="services"
        className="scroll-mt-16 sm:scroll-mt-20 py-12 sm:py-16 lg:py-20 border-b border-white/[0.06]"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-12">
            <div>
              <span className="text-xs font-mono uppercase tracking-[0.16em] text-violet-400">
                01 / Dynamic Capabilities
              </span>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white text-balance">
                Multi-Service Bento Matrix
              </h2>
              <p className="mt-2 max-w-2xl text-sm sm:text-base text-gray-400">
                Every service tile below is fetched live from Firestore. Click any card
                to jump straight to its full specification and deliverables.
              </p>
            </div>
            {user?.role === "admin" && (
              <Link
                href="/admin?tab=services"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-violet-500/40 bg-violet-500/10 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition self-start"
              >
                Manage Services in Admin
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>

          {services.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A]/70 p-12 text-center space-y-3">
              <Layers className="w-9 h-9 text-violet-400 mx-auto" />
              <h3 className="font-display text-xl font-semibold text-white">
                No Services Published Yet
              </h3>
              <p className="text-sm text-gray-400 max-w-md mx-auto">
                Services are dynamically managed from the Admin Dashboard — nothing is
                hardcoded. Add IoT, Web Development, Video Editing, or Room Decoration
                from <span className="text-violet-300">/admin</span>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 auto-rows-[minmax(175px,auto)] sm:auto-rows-[minmax(190px,auto)] gap-3.5 sm:gap-4">
              {services.map((svc) => {
                const spanClass =
                  svc.bentoSpan === "wide"
                    ? "sm:col-span-2 lg:col-span-4"
                    : svc.bentoSpan === "tall"
                      ? "sm:col-span-1 lg:col-span-2 lg:row-span-2"
                      : "sm:col-span-1 lg:col-span-2";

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
                    className={`${spanClass} group relative overflow-hidden rounded-2xl sm:rounded-3xl border text-left p-5 sm:p-6 flex flex-col justify-between transition duration-200 motion-reduce:transition-none cursor-pointer ${
                      isSelected
                        ? "border-violet-500/70 bg-[#151824] shadow-[0_0_40px_rgba(124,58,237,0.18)]"
                        : "border-white/[0.08] bg-[#11131A] hover:border-violet-500/45 hover:bg-[#141722] hover:shadow-[0_12px_36px_rgba(0,0,0,0.35)]"
                    }`}
                  >
                    <div className="pointer-events-none absolute -right-12 -top-12 h-36 w-36 rounded-full bg-violet-600/10 blur-2xl group-hover:bg-violet-600/20 transition" />

                    <div className="relative flex items-start justify-between gap-4">
                      <div className="w-11 h-11 rounded-2xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 group-hover:bg-violet-600 group-hover:text-white transition">
                        <ServiceIcon name={svc.icon} className="w-5 h-5" />
                      </div>
                      <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-[11px] font-mono text-gray-300">
                        {svc.category}
                      </span>
                    </div>

                    <div className="relative mt-6 space-y-2">
                      <h3 className="font-display text-xl font-bold text-white group-hover:text-violet-200 transition">
                        {svc.title}
                      </h3>
                      <p className="text-sm text-gray-400 leading-relaxed line-clamp-3">
                        {svc.tagline}
                      </p>
                    </div>

                    <div className="relative mt-6 pt-4 border-t border-white/[0.07] flex items-center justify-between text-xs text-gray-400">
                      <span>{svc.startingPrice || "Custom Quote"}</span>
                      <span className="inline-flex items-center gap-1 text-violet-300 font-medium">
                        {matchingProjects > 0
                          ? `${matchingProjects} Showcase${matchingProjects > 1 ? "s" : ""}`
                          : "Inspect Track"}
                        <ArrowUpRight className="w-3.5 h-3.5" />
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
          className="scroll-mt-16 sm:scroll-mt-20 py-12 sm:py-16 lg:py-20 border-b border-white/[0.06] bg-[#0D0F15]"
        >
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="mb-6 sm:mb-8">
              <span className="text-xs font-mono uppercase tracking-[0.16em] text-violet-400">
                02 / Interactive Service Explorer
              </span>
              <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white text-balance">
                Explore Every Track in Detail
              </h2>
            </div>

            {/* Dynamic Tab Bar */}
            <div
              role="tablist"
              aria-label="Dynamic services tabs"
              className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 mb-6 sm:mb-8"
            >
              {services.map((svc) => {
                const active = svc.id === activeService.id;
                return (
                  <button
                    key={svc.id}
                    id={`service-tab-${svc.id}`}
                    role="tab"
                    aria-selected={active}
                    aria-controls="service-tabpanel"
                    type="button"
                    onClick={() => onSelectService(svc.id)}
                    className={`inline-flex items-center gap-2 whitespace-nowrap shrink-0 snap-start px-3.5 sm:px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-semibold border transition cursor-pointer ${
                      active
                        ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_24px_rgba(124,58,237,0.4)]"
                        : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white hover:border-white/25"
                    }`}
                  >
                    <ServiceIcon name={svc.icon} className="w-4 h-4" />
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
              className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center"
            >
              <div className="lg:col-span-7 space-y-6">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-violet-600/20 border border-violet-500/40 px-3 py-1 text-xs font-semibold text-violet-200">
                    <Sparkles className="w-3.5 h-3.5" />
                    {activeService.category}
                  </span>
                  {activeService.turnaround && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-gray-300">
                      <Clock className="w-3.5 h-3.5 text-violet-400" />
                      {activeService.turnaround}
                    </span>
                  )}
                  {activeService.startingPrice && (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-gray-300">
                      <DollarSign className="w-3.5 h-3.5 text-violet-400" />
                      Starts at {activeService.startingPrice}
                    </span>
                  )}
                </div>

                <div>
                  <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
                    {activeService.title}
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-gray-300 leading-relaxed whitespace-pre-line">
                    {activeService.description}
                  </p>
                </div>

                {activeService.deliverables && activeService.deliverables.length > 0 && (
                  <div>
                    <p className="text-xs font-mono uppercase tracking-wider text-gray-400 mb-3">
                      Core Deliverables
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {activeService.deliverables.map((item, index) => (
                        <div
                          key={`${activeService.id}-deliv-${index}`}
                          className="flex items-start gap-2.5 rounded-xl border border-white/[0.07] bg-[#0B0C10]/70 px-3.5 py-2.5 text-xs sm:text-sm text-gray-200"
                        >
                          <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="pt-2 flex flex-col sm:flex-row flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onHireForService(activeService.id)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.45)] transition cursor-pointer"
                  >
                    Hire Us for {activeService.category}
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <a
                    href="#portfolio"
                    className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl border border-white/15 hover:bg-white/[0.05] text-sm font-medium text-gray-200 transition"
                  >
                    View Related Work
                  </a>
                </div>
              </div>

              <div className="lg:col-span-5">
                {activeService.mediaUrl ? (
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-[4/3]">
                    {activeService.mediaType === "video" ? (
                      <video
                        src={activeService.mediaUrl}
                        controls
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={activeService.mediaUrl}
                        alt={activeService.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-[#151824] to-[#0B0C10] p-8 aspect-[4/3] flex flex-col justify-between">
                    <div className="w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300">
                      <ServiceIcon name={activeService.icon} className="w-7 h-7" />
                    </div>
                    <div className="space-y-2">
                      <p className="text-xs font-mono uppercase tracking-wider text-violet-300">
                        {activeService.category} Architecture
                      </p>
                      <p className="font-display text-xl font-bold text-white">
                        {activeService.tagline}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
