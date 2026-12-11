"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck, Sparkles } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { HeroSection } from "@/components/HeroSection";
import { ServicesShowcase } from "@/components/ServicesShowcase";
import { PortfolioShowcase } from "@/components/PortfolioShowcase";
import { FeedbackAndLogosSection } from "@/components/FeedbackAndLogosSection";
import { HireUsModal } from "@/components/HireUsModal";
import { FeedbackModal } from "@/components/FeedbackModal";
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import type { FeedbackItem, PublicShowcasePayload } from "@/types/domain";

export function LandingPageClient({
  initialData,
}: {
  initialData: PublicShowcasePayload;
}) {
  const { user } = useAuth();
  const [services] = useState(initialData.services);
  const [projects] = useState(initialData.projects);
  const [feedback, setFeedback] = useState(initialData.feedback);
  const [activeServiceId, setActiveServiceId] = useState(
    initialData.services[0]?.id || ""
  );
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | undefined>(
    undefined
  );
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [preselectedProjectId, setPreselectedProjectId] = useState<string | undefined>(
    undefined
  );

  const featuredProject =
    projects.find((p) => p.featured) || projects[0] || undefined;

  const needsSetup =
    !initialData.systemStatus.firebaseClientConfigured ||
    !initialData.systemStatus.firebaseAdminConfigured ||
    !initialData.systemStatus.hasAdmins;

  function openHireModal(serviceId?: string) {
    setPreselectedServiceId(serviceId);
    setHireModalOpen(true);
  }

  function openFeedbackModal(projectId?: string) {
    setPreselectedProjectId(projectId);
    setFeedbackModalOpen(true);
  }

  function handleFeedbackSubmitted(newItem: FeedbackItem) {
    if (newItem.status === "approved") {
      setFeedback((prev) => [newItem, ...prev]);
    }
  }

  return (
    <div className="min-h-screen bg-[#0B0C10] text-gray-100 flex flex-col">
      <Navbar
        brandName={initialData.settings.brandName}
        brandLogoUrl={initialData.settings.brandLogoUrl}
        onOpenHireUs={() => openHireModal()}
        showSetupHint={needsSetup}
      />

      <main className="flex-1">
        <HeroSection
          settings={initialData.settings}
          services={services}
          featuredProject={featuredProject}
          stats={initialData.stats}
          needsSetup={needsSetup}
          onOpenHireUs={() => openHireModal()}
          onSelectServiceTab={(id) => {
            setActiveServiceId(id);
            document
              .getElementById("service-tabs")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        />

        <ServicesShowcase
          services={services}
          projects={projects}
          activeServiceId={activeServiceId}
          onSelectService={setActiveServiceId}
          onHireForService={(id) => openHireModal(id)}
        />

        <PortfolioShowcase
          projects={projects}
          services={services}
          feedback={feedback}
          onLeaveFeedback={(projId) => openFeedbackModal(projId)}
          onRequestSimilar={(svcId) => openHireModal(svcId)}
        />

        <FeedbackAndLogosSection
          clientLogos={initialData.settings.clientLogos || []}
          projects={projects}
          feedback={feedback}
          onLeaveFeedback={() => openFeedbackModal()}
        />

        {/* High-Impact Bottom Hire Us CTA */}
        <section className="py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-3xl border border-violet-500/30 bg-gradient-to-br from-violet-950/50 via-[#11131A] to-[#0B0C10] p-8 sm:p-14 text-center">
              <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-64 w-64 rounded-full bg-violet-600/25 blur-[90px]" />
              <div className="relative max-w-2xl mx-auto space-y-5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3.5 py-1 text-xs font-semibold text-violet-200">
                  <Sparkles className="w-3.5 h-3.5" />
                  Ready to Launch?
                </span>
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-white">
                  Turn your next hardware, web, video, or spatial project into reality.
                </h2>
                <p className="text-sm sm:text-base text-gray-300">
                  Share your requirements in 60 seconds. Our team receives an instant
                  email alert and routes your brief into our collaboration hub.
                </p>
                <div className="pt-2 flex flex-wrap justify-center gap-4">
                  <button
                    type="button"
                    onClick={() => openHireModal()}
                    className="inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-sm sm:text-base font-semibold text-white shadow-[0_0_32px_rgba(124,58,237,0.5)] transition cursor-pointer"
                  >
                    Hire Us Now
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <Link
                    href={user ? getDashboardPathForRole(user.role) : "/login"}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-gray-200 transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-violet-400" />
                    {user ? "Open My Portal" : "Client & Team Sign In"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] py-10 text-xs text-gray-500">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src={initialData.settings.brandLogoUrl || "/logo-mark.png"}
              alt={initialData.settings.brandName}
              className="w-7 h-7 rounded-lg object-cover border border-white/10"
            />
            <p>
              © {new Date().getFullYear()} {initialData.settings.brandName} —
              Everything Services. Dynamic Multi-Service Studio Platform.
            </p>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/login" className="hover:text-gray-300 transition">
              Sign In
            </Link>
            <Link href="/admin" className="hover:text-gray-300 transition">
              Admin Panel
            </Link>
            <Link href="/member" className="hover:text-gray-300 transition">
              Member Area
            </Link>
            <Link href="/client" className="hover:text-gray-300 transition">
              Client Portal
            </Link>
            <Link href="/setup" className="hover:text-gray-300 transition">
              Setup
            </Link>
          </div>
        </div>
      </footer>

      <HireUsModal
        open={hireModalOpen}
        onClose={() => setHireModalOpen(false)}
        services={services}
        preselectedServiceId={preselectedServiceId}
      />

      <FeedbackModal
        open={feedbackModalOpen}
        onClose={() => setFeedbackModalOpen(false)}
        projects={projects}
        preselectedProjectId={preselectedProjectId}
        onSubmitted={handleFeedbackSubmitted}
      />
    </div>
  );
}
