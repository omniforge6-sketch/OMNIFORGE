"use client";

import React, { useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck, Sparkles } from "lucide-react";
import { collection, query, where } from "firebase/firestore";
import { Navbar } from "@/components/Navbar";
import { HeroSection } from "@/components/HeroSection";
import { ServicesShowcase } from "@/components/ServicesShowcase";
import { ProductsShowcase } from "@/components/ProductsShowcase";
import { PortfolioShowcase } from "@/components/PortfolioShowcase";
import { FeedbackAndLogosSection } from "@/components/FeedbackAndLogosSection";

const HireUsModal = dynamic(
  () => import("@/components/HireUsModal").then((mod) => mod.HireUsModal),
  { ssr: false }
);
const FeedbackModal = dynamic(
  () => import("@/components/FeedbackModal").then((mod) => mod.FeedbackModal),
  { ssr: false }
);
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  normalizeFeedback,
  normalizeProduct,
  normalizeProject,
  normalizeService,
  normalizeSiteSettings,
  sortByCreatedDesc,
  sortProducts,
  sortServices,
  subscribeDoc,
  subscribeQuery,
} from "@/lib/firebase/realtime";
import type {
  FeedbackItem,
  ProductItem,
  ProjectItem,
  PublicShowcasePayload,
  ServiceItem,
  SiteSettings,
} from "@/types/domain";

export function LandingPageClient({
  initialData,
}: {
  initialData: PublicShowcasePayload;
}) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<SiteSettings>(initialData.settings);
  const [services, setServices] = useState<ServiceItem[]>(initialData.services);
  const [products, setProducts] = useState<ProductItem[]>(
    initialData.products || []
  );
  const [projects, setProjects] = useState<ProjectItem[]>(initialData.projects);
  const [feedback, setFeedback] = useState<FeedbackItem[]>(initialData.feedback);
  const [activeServiceId, setActiveServiceId] = useState(
    initialData.services[0]?.id || ""
  );
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [preselectedServiceId, setPreselectedServiceId] = useState<string | undefined>(
    undefined
  );
  const [preselectedProductSubject, setPreselectedProductSubject] = useState<
    string | undefined
  >(undefined);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [preselectedProjectId, setPreselectedProjectId] = useState<string | undefined>(
    undefined
  );

  // Real-time Firestore onSnapshot listeners for public showcase collections
  useEffect(() => {
    const db = getFirebaseDb();
    if (!db) return;

    const unsubSettings = subscribeDoc<Partial<SiteSettings>>(
      "site_settings",
      "main",
      (docData) => {
        if (docData) setSettings(normalizeSiteSettings(docData));
      }
    );

    const unsubServices = subscribeQuery<ServiceItem>(
      query(collection(db, "services"), where("published", "==", true)),
      (items) => {
        const sorted = sortServices(items.map(normalizeService));
        setServices(sorted);
        setActiveServiceId((prev) =>
          prev && sorted.some((s) => s.id === prev)
            ? prev
            : sorted[0]?.id || ""
        );
      }
    );

    const unsubProjects = subscribeQuery<ProjectItem>(
      query(collection(db, "projects"), where("published", "==", true)),
      (items) => {
        setProjects(sortByCreatedDesc(items.map(normalizeProject)));
      }
    );

    const unsubProducts = subscribeQuery<ProductItem>(
      query(collection(db, "products"), where("published", "==", true)),
      (items) => {
        setProducts(sortProducts(items.map(normalizeProduct)));
      }
    );

    const unsubFeedback = subscribeQuery<FeedbackItem>(
      query(collection(db, "feedback"), where("status", "==", "approved")),
      (items) => {
        setFeedback(sortByCreatedDesc(items.map(normalizeFeedback)));
      }
    );

    return () => {
      unsubSettings();
      unsubServices();
      unsubProjects();
      unsubProducts();
      unsubFeedback();
    };
  }, []);

  const stats = useMemo(() => {
    const reviewCount = feedback.length;
    const averageRating =
      reviewCount > 0
        ? Number(
            (
              feedback.reduce((sum, item) => sum + (Number(item.rating) || 5), 0) /
              reviewCount
            ).toFixed(1)
          )
        : 0;
    return {
      activeServices: services.length,
      projectsDelivered: projects.length,
      averageRating,
      reviewCount,
    };
  }, [services, projects, feedback]);

  const featuredProject =
    projects.find((p) => p.featured) || projects[0] || undefined;

  const needsSetup =
    !initialData.systemStatus.firebaseClientConfigured ||
    !initialData.systemStatus.firebaseAdminConfigured ||
    !initialData.systemStatus.hasAdmins;

  function openHireModal(serviceId?: string, productSubject?: string) {
    setPreselectedServiceId(serviceId);
    setPreselectedProductSubject(productSubject);
    setHireModalOpen(true);
  }

  function handleRequestProduct(product: ProductItem) {
    const label = product.sku
      ? `${product.name} (SKU: ${product.sku})`
      : product.name;
    openHireModal(undefined, label);
  }

  function openFeedbackModal(projectId?: string) {
    setPreselectedProjectId(projectId);
    setFeedbackModalOpen(true);
  }

  function handleFeedbackSubmitted(newItem: FeedbackItem) {
    if (newItem.status === "approved") {
      setFeedback((prev) =>
        prev.some((item) => item.id === newItem.id) ? prev : [newItem, ...prev]
      );
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 flex flex-col">
      <Navbar
        brandName={settings.brandName}
        brandLogoUrl={settings.brandLogoUrl}
        onOpenHireUs={() => openHireModal()}
        showSetupHint={needsSetup}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <HeroSection
          settings={settings}
          services={services}
          featuredProject={featuredProject}
          stats={stats}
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

        <ProductsShowcase
          products={products}
          onRequestProduct={handleRequestProduct}
        />

        <FeedbackAndLogosSection
          clientLogos={settings.clientLogos || []}
          projects={projects}
          feedback={feedback}
          onLeaveFeedback={() => openFeedbackModal()}
        />

        {/* High-Impact Bottom Hire Us CTA */}
        <section className="py-12 sm:py-16 lg:py-20">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-gradient-to-br from-violet-950/50 via-[#11131A] to-[#0B0C10] p-6 sm:p-14 text-center">
              <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-64 w-64 rounded-full bg-violet-600/25 blur-[90px]" />
              <div className="relative max-w-2xl mx-auto space-y-4 sm:space-y-5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-3.5 py-1 text-xs font-semibold text-violet-200">
                  <Sparkles className="w-3.5 h-3.5" />
                  Ready to Launch?
                </span>
                <h2 className="font-display text-2xl sm:text-4xl font-bold text-white leading-tight text-balance">
                  Turn your next hardware, web, video, or spatial project into reality.
                </h2>
                <p className="text-sm sm:text-base text-gray-300">
                  Share your requirements in 60 seconds. Our team receives an instant
                  email alert and routes your brief into our collaboration hub.
                </p>
                <div className="pt-2 flex flex-col sm:flex-row flex-wrap justify-center gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => openHireModal()}
                    className="inline-flex items-center justify-center gap-2 px-6 sm:px-7 py-3 sm:py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-500 text-sm sm:text-base font-semibold text-white shadow-[0_0_32px_rgba(124,58,237,0.5)] transition cursor-pointer"
                  >
                    Hire Us Now
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <Link
                    href={user ? getDashboardPathForRole(user.role) : "/login"}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 sm:py-3.5 rounded-2xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-sm font-medium text-gray-200 transition"
                  >
                    <ShieldCheck className="w-4 h-4 text-violet-400" />
                    {user
                      ? user.role === "client"
                        ? "Track Services & Settings"
                        : "Open My Portal"
                      : "Client & Team Sign In"}
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] py-8 sm:py-10 pb-[max(2rem,env(safe-area-inset-bottom))] text-xs text-gray-400">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row items-center gap-2.5 sm:gap-3 text-center sm:text-left">
            <img
              src={settings.brandLogoUrl || "/logo-mark.png"}
              alt={settings.brandName}
              loading="lazy"
              decoding="async"
              className="w-7 h-7 rounded-lg object-cover border border-white/10 shrink-0"
            />
            <p>
              © {new Date().getFullYear()} {settings.brandName} —
              Everything Services. Dynamic Multi-Service Studio Platform.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-5 gap-y-2.5">
            <Link href="/login" className="hover:text-white transition">
              Sign In
            </Link>
            <Link href="/admin" className="hover:text-white transition">
              Admin Panel
            </Link>
            <Link href="/member" className="hover:text-white transition">
              Member Area
            </Link>
            <Link href="/client" className="hover:text-white transition">
              Settings &amp; Track
            </Link>
            <Link href="/setup" className="hover:text-white transition">
              Setup
            </Link>
          </div>
        </div>
      </footer>

      {hireModalOpen && (
        <HireUsModal
          open={hireModalOpen}
          onClose={() => setHireModalOpen(false)}
          services={services}
          preselectedServiceId={preselectedServiceId}
          preselectedSubject={preselectedProductSubject}
        />
      )}

      {feedbackModalOpen && (
        <FeedbackModal
          open={feedbackModalOpen}
          onClose={() => setFeedbackModalOpen(false)}
          projects={projects}
          preselectedProjectId={preselectedProjectId}
          onSubmitted={handleFeedbackSubmitted}
        />
      )}
    </div>
  );
}
