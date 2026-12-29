"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpRight,
  FolderKanban,
  Layers,
  MessageSquarePlus,
  Package,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { HeroSection } from "@/components/HeroSection";
import { ServicesShowcase } from "@/components/ServicesShowcase";
import { ProductsShowcase } from "@/components/ProductsShowcase";
import { PortfolioShowcase } from "@/components/PortfolioShowcase";
import { FeedbackAndLogosSection } from "@/components/FeedbackAndLogosSection";
import { SocialIcon } from "@/components/SocialIcon";

const HireUsModal = dynamic(
  () => import("@/components/HireUsModal").then((mod) => mod.HireUsModal),
  { ssr: false }
);
const FeedbackModal = dynamic(
  () => import("@/components/FeedbackModal").then((mod) => mod.FeedbackModal),
  { ssr: false }
);
const PublicChatWidget = dynamic(
  () => import("@/components/PublicChatWidget").then((mod) => mod.PublicChatWidget),
  { ssr: false }
);
import { getDashboardPathForRole, useAuth } from "@/context/AuthContext";
import { applyThemeToDocument } from "@/lib/design-studio/theme-presets";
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
  const [systemStatus, setSystemStatus] = useState(initialData.systemStatus);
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
  const [preselectedRefProject, setPreselectedRefProject] = useState<{
    id: string;
    title: string;
  } | null>(null);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [preselectedProjectId, setPreselectedProjectId] = useState<string | undefined>(
    undefined
  );

  const lastSyncRef = useRef<number>(Date.now());

  useEffect(() => {
    setSettings(initialData.settings);
    if (initialData.settings?.theme) {
      applyThemeToDocument(initialData.settings.theme);
    }
    setServices(initialData.services);
    setProducts(initialData.products || []);
    setProjects(initialData.projects);
    setFeedback(initialData.feedback);
    setSystemStatus(initialData.systemStatus);
  }, [initialData]);

  // Refresh via cached server endpoint only on tab return (>60s stale)
  // Eliminates 5 redundant unpaginated client onSnapshot streams on every public landing visit.
  useEffect(() => {
    const handleVisibilityRefresh = () => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastSyncRef.current < 60_000) return;
      lastSyncRef.current = Date.now();
      fetch("/api/public/showcase")
        .then((res) => (res.ok ? res.json() : null))
        .then((data: PublicShowcasePayload | null) => {
          if (!data) return;
          if (data.settings) {
            setSettings(data.settings);
            if (data.settings.theme) applyThemeToDocument(data.settings.theme);
          }
          if (Array.isArray(data.services)) setServices(data.services);
          if (Array.isArray(data.projects)) setProjects(data.projects);
          if (Array.isArray(data.products)) setProducts(data.products);
          if (Array.isArray(data.feedback)) setFeedback(data.feedback);
          if (data.systemStatus) setSystemStatus(data.systemStatus);
        })
        .catch(() => {});
    };

    document.addEventListener("visibilitychange", handleVisibilityRefresh);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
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
    !systemStatus.firebaseClientConfigured ||
    !systemStatus.firebaseAdminConfigured ||
    !systemStatus.hasAdmins;

  function openHireModal(
    serviceId?: string,
    productSubject?: string,
    project?: ProjectItem
  ) {
    setPreselectedServiceId(serviceId);
    setPreselectedProductSubject(productSubject);
    setPreselectedRefProject(
      project ? { id: project.id, title: project.title } : null
    );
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

  const activeFlags = settings.featureFlags;
  const showPortfolio = activeFlags?.enablePortfolioShowcase !== false;
  const showProducts = activeFlags?.enableProductsShowcase !== false;

  return (
    <div className="min-h-[100dvh] bg-[var(--of-canvas)] text-[var(--of-ink-primary)] flex flex-col">
      {activeFlags?.maintenanceBannerEnabled && (
        <div
          role="status"
          className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-center text-xs text-amber-200"
        >
          {activeFlags.maintenanceBannerMessage ||
            "Scheduled platform maintenance notice: new inquiries may experience slight response delays."}
        </div>
      )}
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
            const reduceMotion = window.matchMedia(
              "(prefers-reduced-motion: reduce)"
            ).matches;
            document
              .getElementById("service-tabs")
              ?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" });
          }}
        />

        <ServicesShowcase
          services={services}
          projects={projects}
          activeServiceId={activeServiceId}
          onSelectService={setActiveServiceId}
          onHireForService={(id) => openHireModal(id)}
        />

        {showPortfolio && (
          <PortfolioShowcase
            projects={projects}
            services={services}
            feedback={feedback}
            onLeaveFeedback={(projId) => openFeedbackModal(projId)}
            onRequestSimilar={(svcId, proj) => openHireModal(svcId, undefined, proj)}
          />
        )}

        {showProducts && (
          <ProductsShowcase
            products={products}
            onRequestProduct={handleRequestProduct}
          />
        )}

        <FeedbackAndLogosSection
          clientLogos={settings.clientLogos || []}
          projects={projects}
          feedback={feedback}
          onLeaveFeedback={() => openFeedbackModal()}
        />

        {/* High-Impact Bottom Hire Us CTA */}
        <section className="py-4 sm:py-6 lg:py-8">
          <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
            <div
              className="relative overflow-hidden border border-violet-500/30 bg-[var(--of-surface-1)] p-3.5 sm:p-6 lg:p-7 text-center"
              style={{ borderRadius: "var(--of-card-radius)" }}
            >
              <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 h-56 w-56 rounded-full bg-violet-600/25 blur-[80px]" />
              <div className="relative max-w-xl mx-auto space-y-2.5 sm:space-y-3.5">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/30 bg-violet-500/15 px-2.5 py-0.5 text-[10px] sm:text-[11px] font-semibold text-violet-200">
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Ready to Launch?
                </span>
                <h2 className="font-display text-base sm:text-xl lg:text-2xl font-bold text-white leading-tight text-balance">
                  Turn your next hardware, web, video, or spatial project into reality.
                </h2>
                <p className="text-[11px] sm:text-sm text-gray-300">
                  Tell us what you want to build in 60 seconds. Our team will review
                  your project brief and follow up promptly.
                </p>
                <div className="pt-0.5 grid grid-cols-2 sm:flex sm:flex-wrap justify-center gap-2 sm:gap-2.5">
                  <button
                    type="button"
                    onClick={() => openHireModal()}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl bg-violet-600 hover:bg-violet-500 text-[11px] sm:text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.4)] transition cursor-pointer"
                  >
                    Hire Us Now
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                  <Link
                    href={user ? getDashboardPathForRole(user.role) : "/login"}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-[11px] sm:text-xs font-medium text-gray-200 transition"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {user
                        ? user.role === "admin"
                          ? "Admin Panel"
                          : user.role === "member"
                            ? "Member Area"
                            : "Client Portal"
                        : "Sign In"}
                    </span>
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/[0.06] py-4 sm:py-6 pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-6 text-[11px] sm:text-xs text-gray-400">
        <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6 space-y-4 sm:space-y-5">
          {/* Dynamic Social Media Channels Strip */}
          {(settings.socialLinks || []).filter(
            (s) => s.active !== false && s.url && !s.isPlaceholder
          ).length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3.5 sm:pb-4 border-b border-white/[0.06]">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-[0.16em] text-gray-400 text-center sm:text-left">
                {settings.socialSectionTitle?.trim() ||
                  `Connect with ${settings.brandName}`}
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-end gap-1.5">
                {(settings.socialLinks || [])
                  .filter((s) => s.active !== false && s.url && !s.isPlaceholder)
                  .map((social) => (
                    <a
                      key={social.id}
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={social.label}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-[var(--of-hairline)] bg-[var(--of-surface-1)] hover:bg-[var(--of-surface-2)] hover:border-violet-500/50 hover:text-white text-[11px] font-medium text-gray-200 transition"
                    >
                      <SocialIcon
                        platform={social.platform}
                        customIconUrl={social.customIconUrl}
                        alt=""
                        className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-violet-400 shrink-0"
                      />
                      <span>{social.label}</span>
                    </a>
                  ))}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-2 sm:gap-3 text-center sm:text-left">
              <img
                src={settings.brandLogoUrl || "/logo-mark.png"}
                alt={settings.brandName}
                loading="lazy"
                decoding="async"
                className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg object-cover border border-white/10 shrink-0"
              />
              <p>
                © {new Date().getFullYear()} {settings.brandName} —
                Everything Services.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center sm:justify-end gap-x-4 sm:gap-x-5 gap-y-2">
              <a href="#services" className="hover:text-white transition">
                Services
              </a>
              <a href="#portfolio" className="hover:text-white transition">
                Projects
              </a>
              <a href="#products" className="hover:text-white transition">
                Products
              </a>
              <Link href="/team" className="hover:text-white transition">
                Our Team
              </Link>
              {user ? (
                <Link
                  href={getDashboardPathForRole(user.role)}
                  className="text-violet-300 hover:text-white font-medium transition"
                >
                  {user.role === "admin"
                    ? "Admin Panel"
                    : user.role === "member"
                      ? "Member Workspace"
                      : "Client Portal"}
                </Link>
              ) : (
                <Link href="/login" className="hover:text-white transition">
                  Sign In
                </Link>
              )}
              {needsSetup && (
                <Link href="/setup" className="text-violet-300 hover:text-white transition">
                  Initial Setup
                </Link>
              )}
              <Link href="/privacy" className="hover:text-white transition">
                Privacy Policy
              </Link>
              <Link href="/terms" className="hover:text-white transition">
                Terms
              </Link>
            </div>
          </div>
        </div>
      </footer>

      {/* Flipkart-style Slim Mobile Bottom App Bar (<= 5 items) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#0B0C10]/95 backdrop-blur-xl backdrop-saturate-150 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-14 max-w-md mx-auto">
          <a
            href="#services"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <Layers className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <span>Services</span>
          </a>
          <a
            href="#portfolio"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <FolderKanban className="w-4 h-4 text-gray-300" aria-hidden="true" />
            <span>Portfolio</span>
          </a>
          <a
            href="#products"
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <Package className="w-4 h-4 text-gray-300" aria-hidden="true" />
            <span>Products</span>
          </a>
          <button
            type="button"
            onClick={() => openHireModal()}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-violet-300 hover:text-violet-200 transition cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4 text-violet-400" aria-hidden="true" />
            <span>Hire Us</span>
          </button>
          <Link
            href={user ? getDashboardPathForRole(user.role) : "/login"}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-gray-300 hover:text-violet-300 transition"
          >
            <UserCheck className="w-4 h-4 text-gray-300" aria-hidden="true" />
            <span>{user ? "Account" : "Sign In"}</span>
          </Link>
        </div>
      </nav>

      {hireModalOpen && (
        <HireUsModal
          open={hireModalOpen}
          onClose={() => setHireModalOpen(false)}
          services={services}
          requestType={preselectedRefProject ? "existing_project" : "custom"}
          preselectedServiceId={preselectedServiceId}
          preselectedSubject={preselectedProductSubject}
          referenceProjectId={preselectedRefProject?.id}
          referenceProjectTitle={preselectedRefProject?.title}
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

      <PublicChatWidget
        brandName={settings.brandName}
        onOpenHireUs={() => openHireModal()}
      />
    </div>
  );
}
