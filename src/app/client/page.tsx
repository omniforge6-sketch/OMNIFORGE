"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  CheckCircle2,
  FolderKanban,
  Image as ImageIcon,
  Inbox,
  Layers,
  Link2,
  MessageSquare,
  MessageSquarePlus,
  Package,
  Plus,
  Radio,
  RefreshCw,
  Rocket,
  Settings,
  Star,
  Trash2,
} from "lucide-react";
import { collection, limit, query, where } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { DashboardCardsSkeleton } from "@/components/Skeletons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { ServiceIcon } from "@/components/ServiceIcon";
import { isImageMediaUrl } from "@/lib/image-resize";
import type { ThreadSummaryItem } from "@/components/messaging/ProjectMessagingHub";

const TabFallback = () => <DashboardCardsSkeleton cards={3} />;

const HireUsModal = dynamic(
  () => import("@/components/HireUsModal").then((m) => m.HireUsModal),
  { ssr: false }
);
const FeedbackModal = dynamic(
  () => import("@/components/FeedbackModal").then((m) => m.FeedbackModal),
  { ssr: false }
);
const ProductsShowcase = dynamic(
  () => import("@/components/ProductsShowcase").then((m) => m.ProductsShowcase),
  { loading: TabFallback }
);
const ProjectMessagingHub = dynamic(
  () => import("@/components/messaging/ProjectMessagingHub").then((m) => m.ProjectMessagingHub),
  { loading: TabFallback }
);
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { isApprovedPublishedItem } from "@/lib/catalog-approval";
import { DEFAULT_PAYMENT_SETTINGS } from "@/lib/payment";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  clearLocalCacheKeys,
  fetchQueryCachedFirst,
  normalizeDeliverable,
  normalizeFeedback,
  normalizeLead,
  normalizeProduct,
  normalizeProject,
  normalizeService,
  readLocalCache,
  sortByCreatedDesc,
  sortProducts,
  sortServices,
  subscribeQueryDeduped,
  writeLocalCache,
} from "@/lib/firebase/realtime";
import type {
  DeliverableSubmission,
  FeedbackItem,
  LeadItem,
  PaymentSettings,
  ProductItem,
  ProjectItem,
  RequestType,
  ServiceItem,
  UserRole,
} from "@/types/domain";

const CLIENT_ALLOWED_ROLES: UserRole[] = ["client", "member", "admin"];
const VALID_CLIENT_TABS = new Set([
  "services",
  "portfolio",
  "products",
  "inquiries",
  "messages",
  "reviews",
  "settings",
]);

function ClientPortalContent() {
  const {
    user,
    firebaseUser,
    signOut,
    linkGoogleToCurrentUser,
  } = useAuth();
  const searchParams = useSearchParams();
  const rawTabParam = searchParams.get("tab") || "services";
  const initialClientTab = VALID_CLIENT_TABS.has(rawTabParam)
    ? rawTabParam
    : rawTabParam === "requests"
      ? "inquiries"
      : rawTabParam === "feedback"
        ? "reviews"
        : "services";
  const [activeTab, setActiveTab] = useState(initialClientTab);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab && VALID_CLIENT_TABS.has(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);
  const [portfolioCategory, setPortfolioCategory] = useState("All");
  const [queryLimit, setQueryLimit] = useState(15);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [feedbackLoaded, setFeedbackLoaded] = useState(false);
  const [deletingFeedbackId, setDeletingFeedbackId] = useState<string | null>(null);
  const toast = useToast();
  const [linkingProvider, setLinkingProvider] = useState(false);
  const [linkMessage, setLinkMessage] = useState("");
  const [linkError, setLinkError] = useState("");
  const [marketingOptOut, setMarketingOptOut] = useState(false);
  const [savingEmailPref, setSavingEmailPref] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableSubmission[]>([]);
  const [myFeedback, setMyFeedback] = useState<FeedbackItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>(
    DEFAULT_PAYMENT_SETTINGS
  );
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [hireConfig, setHireConfig] = useState<{
    requestType: RequestType;
    serviceId?: string;
    preselectedSubject?: string;
    referenceProjectId?: string;
    referenceProjectTitle?: string;
  }>({ requestType: "custom" });
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(
    undefined
  );
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);
  const rulesFallbackRef = useRef(false);
  const [portalError, setPortalError] = useState("");
  const userEmail = user?.email || "";
  const firebaseUid = firebaseUser?.uid || "";

  useEffect(() => {
    let active = true;
    fetch("/api/public/showcase")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.settings?.payment) return;
        setPaymentSettings(data.settings.payment as PaymentSettings);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const loadDeliverablesFromApi = useCallback(async () => {
    try {
      const res = await authFetch(`/api/deliverables?limit=${queryLimit}`);
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.deliverables)) {
        setDeliverables(
          (data.deliverables as DeliverableSubmission[]).map(normalizeDeliverable)
        );
      }
    } catch {
      // Ignore secondary deliverable fallback failures
    }
  }, [queryLimit]);

  const loadFallbackFromApi = useCallback(async () => {
    try {
      setPortalError("");
      const [leadsRes, delivRes, projRes, svcRes, prodRes] = await Promise.all([
        authFetch(`/api/leads?limit=${queryLimit}`),
        authFetch(`/api/deliverables?limit=${queryLimit}`),
        authFetch(`/api/projects?fields=summary&limit=${queryLimit}`),
        authFetch("/api/services?limit=25"),
        authFetch("/api/products?limit=25"),
      ]);
      const [leadsData, delivData, projData, svcData, prodData] = await Promise.all([
        leadsRes.json().catch(() => ({})),
        delivRes.json().catch(() => ({})),
        projRes.json().catch(() => ({})),
        svcRes.json().catch(() => ({})),
        prodRes.json().catch(() => ({})),
      ]);
      if (!leadsRes.ok) {
        throw new Error(leadsData?.error || "Failed to load your requests.");
      }
      if (delivRes.ok) {
        setDeliverables(
          (delivData.deliverables || []).map(normalizeDeliverable)
        );
      }
      setLeads((leadsData.leads || []).map(normalizeLead));
      if (projRes.ok) {
        setProjects(
          (projData.projects || [])
            .map(normalizeProject)
            .filter(isApprovedPublishedItem)
        );
      }
      if (svcRes.ok) {
        setServices(
          sortServices(
            (svcData.services || [])
              .map(normalizeService)
              .filter(isApprovedPublishedItem)
          )
        );
      }
      if (prodRes.ok) {
        setProducts(
          sortProducts(
            (prodData.products || [])
              .map(normalizeProduct)
              .filter(isApprovedPublishedItem)
          )
        );
      }
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : "Failed to load portal data."
      );
    } finally {
      setLoading(false);
    }
  }, [queryLimit]);

  const loadCatalogData = useCallback(
    async (forceServer = false) => {
      const db = getFirebaseDb();
      if (!db || rulesFallbackRef.current) {
        await loadFallbackFromApi();
        return;
      }
      try {
        const [rawServices, rawProjects, rawProducts] = await Promise.all([
          fetchQueryCachedFirst<ServiceItem>(
            query(collection(db, "services"), where("published", "==", true), limit(25)),
            "client_services",
            { forceServer, maxAgeMs: 180_000 }
          ),
          fetchQueryCachedFirst<ProjectItem>(
            query(
              collection(db, "projects"),
              where("published", "==", true),
              limit(queryLimit)
            ),
            `client_projects_${queryLimit}`,
            { forceServer, maxAgeMs: 180_000 }
          ),
          fetchQueryCachedFirst<ProductItem>(
            query(
              collection(db, "products"),
              where("published", "==", true),
              limit(25)
            ),
            "client_products",
            { forceServer, maxAgeMs: 180_000 }
          ),
        ]);
        setServices(
          sortServices(rawServices.map(normalizeService).filter(isApprovedPublishedItem))
        );
        setProjects(
          sortByCreatedDesc(rawProjects.map(normalizeProject).filter(isApprovedPublishedItem))
        );
        setProducts(
          sortProducts(rawProducts.map(normalizeProduct).filter(isApprovedPublishedItem))
        );
      } catch (err) {
        const fbErr = err as { code?: string };
        if (fbErr?.code === "permission-denied") {
          rulesFallbackRef.current = true;
          setRulesFallbackNotice(true);
          await loadFallbackFromApi();
        } else {
          setPortalError("Unable to sync service catalog. Click Refresh to retry.");
        }
      }
    },
    [queryLimit, loadFallbackFromApi]
  );

  const loadMyFeedback = useCallback(
    async (forceServer = false) => {
      if (!userEmail) return;
      const db = getFirebaseDb();
      if (!db || rulesFallbackRef.current) {
        try {
          const res = await authFetch(`/api/feedback?scope=mine&limit=${queryLimit}`);
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            throw new Error(data?.error || "Failed to load feedback.");
          }
          setMyFeedback((data.feedback || []).map(normalizeFeedback));
          setFeedbackLoaded(true);
        } catch (err) {
          setPortalError(
            err instanceof Error ? err.message : "Failed to load your reviews."
          );
        }
        return;
      }
      try {
        const items = await fetchQueryCachedFirst<FeedbackItem>(
          query(
            collection(db, "feedback"),
            where("clientEmail", "==", userEmail),
            limit(queryLimit)
          ),
          `client_feedback_${userEmail}_${queryLimit}`,
          { forceServer, maxAgeMs: 120_000 }
        );
        setMyFeedback(sortByCreatedDesc(items.map(normalizeFeedback)));
        setFeedbackLoaded(true);
      } catch (err) {
        const fbErr = err as { code?: string };
        if (fbErr?.code === "permission-denied") {
          rulesFallbackRef.current = true;
          setRulesFallbackNotice(true);
          const res = await authFetch(`/api/feedback?scope=mine&limit=${queryLimit}`);
          const data = await res.json().catch(() => ({}));
          if (res.ok) {
            setMyFeedback((data.feedback || []).map(normalizeFeedback));
            setFeedbackLoaded(true);
          }
        }
      }
    },
    [userEmail, queryLimit]
  );

  useEffect(() => {
    if (!userEmail) {
      setLoading(false);
      return;
    }

    const cachedServices = readLocalCache<ServiceItem[]>("client_services", 180_000);
    const cachedProducts = readLocalCache<ProductItem[]>("client_products", 180_000);
    const cachedProjects = readLocalCache<ProjectItem[]>(
      `client_projects_${queryLimit}`,
      180_000
    );
    const cachedLeads = readLocalCache<LeadItem[]>(
      `client_leads_${userEmail}_${queryLimit}`,
      120_000
    );
    if (cachedServices) setServices(cachedServices);
    if (cachedProducts) setProducts(cachedProducts);
    if (cachedProjects) setProjects(cachedProjects);
    if (cachedLeads) setLeads(cachedLeads);
    if (cachedServices || cachedProducts || cachedProjects || cachedLeads) setLoading(false);

    const db = getFirebaseDb();
    if (!db || !firebaseUid || rulesFallbackNotice) {
      void loadFallbackFromApi();
      return;
    }

    let cancelled = false;
    let fallbackTriggered = false;
    const watchdogTimer = window.setTimeout(() => {
      if (!cancelled && !fallbackTriggered) {
        fallbackTriggered = true;
        void loadFallbackFromApi();
      }
    }, 8000);

    const handleListenerError = (err: { code?: string }) => {
      if (cancelled) return;
      if (err?.code === "permission-denied" && !fallbackTriggered) {
        fallbackTriggered = true;
        rulesFallbackRef.current = true;
        setRulesFallbackNotice(true);
        void loadFallbackFromApi();
        return;
      }
      setLoading(false);
    };

    // Only 2 deduped live listeners for active client requests & verified deliveries
    const unsubLeads = subscribeQueryDeduped<LeadItem>(
      `client:leads:${userEmail}:${queryLimit}`,
      query(
        collection(db, "leads"),
        where("clientEmail", "==", userEmail),
        limit(queryLimit)
      ),
      (items) => {
        if (!cancelled) {
          const sorted = sortByCreatedDesc(items.map(normalizeLead));
          setLeads(sorted);
          writeLocalCache(`client_leads_${userEmail}_${queryLimit}`, sorted);
          setLoading(false);
        }
      },
      handleListenerError
    );

    const unsubDeliverables = subscribeQueryDeduped<DeliverableSubmission>(
      `client:deliverables:${userEmail}:${queryLimit}`,
      query(
        collection(db, "deliverables"),
        where("clientEmail", "==", userEmail),
        where("status", "==", "sent_to_client"),
        limit(queryLimit)
      ),
      (items) => {
        if (!cancelled) {
          setDeliverables(sortByCreatedDesc(items.map(normalizeDeliverable)));
        }
      },
      () => {
        if (!cancelled) void loadDeliverablesFromApi();
      }
    );

    // Fetch mostly static services & portfolio projects cache-first (no open listeners)
    void loadCatalogData(false).finally(() => {
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(watchdogTimer);
      unsubLeads();
      unsubDeliverables();
    };
  }, [
    userEmail,
    firebaseUid,
    queryLimit,
    rulesFallbackNotice,
    loadFallbackFromApi,
    loadDeliverablesFromApi,
    loadCatalogData,
  ]);

  // Lazy-load client reviews when opening My Reviews tab or increasing pagination limit
  useEffect(() => {
    if (activeTab === "reviews" && userEmail && firebaseUid) {
      void loadMyFeedback(false);
    }
  }, [activeTab, userEmail, firebaseUid, queryLimit, loadMyFeedback]);

  async function handleRefreshData() {
    if (!userEmail) return;
    setRefreshing(true);
    setPortalError("");
    try {
      clearLocalCacheKeys([
        "client_services",
        "client_products",
        `client_projects_${queryLimit}`,
        `client_leads_${userEmail}_${queryLimit}`,
        `client_feedback_${userEmail}_${queryLimit}`,
      ]);
      await Promise.all([
        loadCatalogData(true),
        loadDeliverablesFromApi(),
        activeTab === "reviews" || feedbackLoaded
          ? loadMyFeedback(true)
          : Promise.resolve(),
      ]);
    } catch (err) {
      setPortalError(
        err instanceof Error ? err.message : "Failed to refresh portal data."
      );
    } finally {
      setRefreshing(false);
    }
  }

  function openCustomRequest(serviceId?: string) {
    setHireConfig({ requestType: "custom", serviceId });
    setHireModalOpen(true);
  }

  function openBuildFromProject(proj: ProjectItem) {
    setHireConfig({
      requestType: "existing_project",
      serviceId: proj.serviceId || undefined,
      referenceProjectId: proj.id,
      referenceProjectTitle: proj.title,
    });
    setHireModalOpen(true);
  }

  async function deleteMyFeedback(id: string) {
    if (!confirm("Delete your submitted review?")) return;
    setDeletingFeedbackId(id);
    try {
      const res = await authFetch(`/api/feedback/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to delete review.");
      }
      if (user) {
        clearLocalCacheKeys([`client_feedback_${user.email}_${queryLimit}`]);
        await loadMyFeedback(true);
      }
      toast.success("Review deleted");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof Error ? err.message : "Could not delete review."
      );
    } finally {
      setDeletingFeedbackId(null);
    }
  }

  async function handleLinkGoogle() {
    setLinkError("");
    setLinkMessage("");
    setLinkingProvider(true);
    try {
      await linkGoogleToCurrentUser();
      setLinkMessage(
        "Google sign-in is now linked to your account. You can sign in with either method."
      );
    } catch (err) {
      setLinkError(
        err instanceof Error ? err.message : "Failed to link Google account."
      );
    } finally {
      setLinkingProvider(false);
    }
  }

  useEffect(() => {
    if (activeTab !== "settings" || !user?.email) return;
    let cancelled = false;
    authFetch("/api/auth/account")
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!cancelled && res.ok) {
          setMarketingOptOut(Boolean(json.marketingOptOut));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeTab, user?.email]);

  async function handleToggleMarketingOptOut(nextOptOut: boolean) {
    setSavingEmailPref(true);
    try {
      const res = await authFetch("/api/auth/account", {
        method: "PATCH",
        body: JSON.stringify({ marketingOptOut: nextOptOut }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to save preference.");
      setMarketingOptOut(Boolean(json.marketingOptOut));
      toast.success(
        nextOptOut ? "Unsubscribed from studio announcements" : "Subscribed to studio announcements"
      );
    } catch (err) {
      toast.error(
        "Could not update preference",
        err instanceof Error ? err.message : "Please retry."
      );
    } finally {
      setSavingEmailPref(false);
    }
  }

  async function handleDeleteMyAccount(e: React.FormEvent) {
    e.preventDefault();
    setDeleteError("");
    if (deleteConfirmText.trim().toUpperCase() !== "DELETE MY ACCOUNT") {
      setDeleteError('Type "DELETE MY ACCOUNT" cleanly to confirm permanent account removal.');
      return;
    }
    setDeletingAccount(true);
    try {
      const res = await authFetch("/api/auth/account", {
        method: "DELETE",
        body: JSON.stringify({ confirmText: "DELETE MY ACCOUNT" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Unable to delete account.");
      }
      await signOut();
      window.location.href = "/";
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Account deletion failed.");
      setDeletingAccount(false);
    }
  }

  // Group published services strictly by category into distinct separated sections
  const servicesByCategory = useMemo(() => {
    const map = new Map<string, ServiceItem[]>();
    for (const svc of services) {
      const cat = (svc.category || "General").trim() || "General";
      const list = map.get(cat) || [];
      list.push(svc);
      map.set(cat, list);
    }
    return Array.from(map.entries());
  }, [services]);

  const portfolioCategories = useMemo(() => {
    const set = new Set<string>(["All"]);
    services.forEach((s) => {
      if (s.category) set.add(s.category);
    });
    projects.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [services, projects]);

  const filteredPortfolio = useMemo(() => {
    if (portfolioCategory === "All") return projects;
    return projects.filter(
      (p) => (p.category || "").toLowerCase() === portfolioCategory.toLowerCase()
    );
  }, [projects, portfolioCategory]);

  const messageThreads = useMemo<ThreadSummaryItem[]>(
    () =>
      leads.map((lead) => ({
        threadId: `lead:${lead.id}`,
        targetType: "lead",
        targetId: lead.id,
        title:
          lead.referenceProjectTitle ||
          lead.serviceTitles?.join(", ") ||
          "Custom Project Request",
        subtitle:
          lead.workMode === "admin_direct"
            ? "Admin Working Directly"
            : lead.workMode === "assigned_admin"
              ? "Assigned Admin Owner"
              : (lead.assignedMemberEmails?.length || 0) > 0
                ? "Assigned Team Working"
                : "Routed to Admin",
        clientEmail: lead.clientEmail,
        status: lead.status,
      })),
    [leads]
  );

  const tabs: DashboardTabItem[] = [
    {
      id: "services",
      label: "Services by Category",
      icon: <Layers className="w-4 h-4" />,
      badge: services.length,
    },
    {
      id: "portfolio",
      label: "Portfolio & Build",
      icon: <FolderKanban className="w-4 h-4" />,
      badge: projects.length,
    },
    {
      id: "products",
      label: "Products Catalog",
      icon: <Package className="w-4 h-4" />,
      badge: products.length,
    },
    {
      id: "inquiries",
      label: "Track Requests",
      icon: <Inbox className="w-4 h-4" />,
      badge: leads.length,
    },
    {
      id: "messages",
      label: "Message Box",
      icon: <MessageSquare className="w-4 h-4" />,
      badge: deliverables.length,
    },
    {
      id: "reviews",
      label: "My Reviews",
      icon: <Star className="w-4 h-4" />,
      badge: feedbackLoaded ? myFeedback.length : undefined,
    },
    {
      id: "settings",
      label: "Account & Settings",
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <DashboardShell
      title="Client Portal & Delivery Hub"
      subtitle="Browse separated service categories, send build requests, chat in real time & receive verified deliverables"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefreshData}
            loading={refreshing}
            aria-label="Refresh portal data"
          >
            {!refreshing && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-mono text-emerald-300">
            <Radio className="w-3 h-3 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            Live Sync
          </span>
          <Button
            variant="primary"
            size="sm"
            onClick={() => openCustomRequest()}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="sm:hidden">Request</span>
            <span className="hidden sm:inline">Submit Custom Request</span>
          </Button>
        </div>
      }
    >
      {portalError && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{portalError}</span>
          <Button
            variant="secondary"
            size="xs"
            loading={refreshing}
            onClick={() => void handleRefreshData()}
          >
            <RefreshCw className="w-3 h-3" aria-hidden="true" />
            Retry
          </Button>
        </div>
      )}

      {rulesFallbackNotice && (
        <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Using standard sync mode. Click Refresh anytime to view the latest updates.
        </div>
      )}

      {loading ? (
        <DashboardCardsSkeleton cards={4} />
      ) : (
        <>
          {/* 1. CATEGORIZED SERVICES UNDER DISTINCT SEPARATED SECTIONS */}
          {activeTab === "services" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    Categorized Studio Services
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400">
                    Each discipline—IoT, Web Building, Photo &amp; Video Editing, Room
                    Decoration, and more—is organized in its own separated section.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => openCustomRequest()}
                  className="w-full sm:w-auto"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Submit Custom Request
                </Button>
              </div>

              {servicesByCategory.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center space-y-3">
                  <Layers className="w-8 h-8 text-violet-400 mx-auto" />
                  <p className="text-sm text-gray-300">
                    No published services yet. You can still submit a custom idea!
                  </p>
                  <Button variant="primary" size="sm" onClick={() => openCustomRequest()}>
                    Submit Custom Request
                  </Button>
                </div>
              ) : (
                <div className="space-y-6">
                  {servicesByCategory.map(([categoryLabel, categoryItems]) => {
                    const catProjects = projects.filter(
                      (p) =>
                        (p.category || "").toLowerCase() ===
                        categoryLabel.toLowerCase()
                    );
                    return (
                      <section
                        key={categoryLabel}
                        aria-label={`${categoryLabel} services section`}
                        className="rounded-2xl sm:rounded-3xl border border-violet-500/20 bg-[#11131A] p-4 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300">
                              <ServiceIcon
                                name={categoryItems[0]?.icon || "Layers"}
                                className="w-4 h-4"
                              />
                            </div>
                            <div>
                              <h3 className="font-display text-lg font-bold text-white">
                                {categoryLabel}
                              </h3>
                              <p className="text-xs text-gray-400">
                                {categoryItems.length} service offering
                                {categoryItems.length === 1 ? "" : "s"}
                                {catProjects.length > 0
                                  ? ` · ${catProjects.length} portfolio example${catProjects.length === 1 ? "" : "s"}`
                                  : ""}
                              </p>
                            </div>
                          </div>
                          {catProjects.length > 0 && (
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setPortfolioCategory(categoryLabel);
                                setActiveTab("portfolio");
                              }}
                            >
                              View {categoryLabel} Builds →
                            </Button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          {categoryItems.map((svc) => (
                            <div
                              key={svc.id}
                              className="rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-4 sm:p-5 flex flex-col justify-between gap-4"
                            >
                              <div className="space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <h4 className="font-display text-base font-bold text-white">
                                    {svc.title}
                                  </h4>
                                  <span className="rounded-full border border-violet-500/30 bg-violet-600/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-200 shrink-0">
                                    {svc.startingPrice || "Custom Quote"}
                                  </span>
                                </div>
                                <p className="text-xs text-gray-300 leading-relaxed">
                                  {svc.description || svc.tagline}
                                </p>
                                {svc.deliverables?.length > 0 && (
                                  <ul className="space-y-1 pt-1">
                                    {svc.deliverables.slice(0, 4).map((item, idx) => (
                                      <li
                                        key={`${svc.id}-deliv-${idx}`}
                                        className="flex items-start gap-1.5 text-[11px] text-gray-400"
                                      >
                                        <CheckCircle2
                                          className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5"
                                          aria-hidden="true"
                                        />
                                        <span>{item}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/[0.06]">
                                <span className="text-[11px] text-gray-400">
                                  Turnaround: {svc.turnaround || "2–4 weeks"}
                                </span>
                                <Button
                                  variant="primary"
                                  size="xs"
                                  onClick={() => openCustomRequest(svc.id)}
                                >
                                  <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                                  Send Request to Build
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. PORTFOLIO SHOWCASE WITH "SEND REQUEST TO BUILD" + "SUBMIT CUSTOM REQUEST" */}
          {activeTab === "portfolio" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    Portfolio Projects
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400">
                    Request an existing showcase build directly, or submit a custom
                    request for your brand-new idea.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => openCustomRequest()}
                  className="w-full sm:w-auto"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Submit Custom Request
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {portfolioCategories.map((cat) => (
                  <Button
                    key={cat}
                    variant={portfolioCategory === cat ? "primary" : "secondary"}
                    size="xs"
                    onClick={() => setPortfolioCategory(cat)}
                  >
                    {cat}
                  </Button>
                ))}
              </div>

              {filteredPortfolio.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center space-y-3">
                  <FolderKanban className="w-8 h-8 text-violet-400 mx-auto" />
                  <p className="text-sm text-gray-400">
                    No portfolio builds in this category yet.
                  </p>
                  <Button variant="primary" size="sm" onClick={() => openCustomRequest()}>
                    Submit Custom Request
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredPortfolio.map((proj) => {
                    const thumb = proj.media?.[0];
                    const projectImages = (proj.media || [])
                      .filter((m) => isImageMediaUrl(m.url, m.type))
                      .map((m, idx) => ({
                        url: m.url,
                        title: proj.title,
                        caption: m.caption || `Image ${idx + 1} · ${proj.category}`,
                      }));
                    return (
                      <div
                        key={proj.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#11131A] overflow-hidden flex flex-col justify-between"
                      >
                        <div>
                          <div className="h-44 sm:h-52 bg-[#06070A] border-b border-white/[0.06] relative flex items-center justify-center p-2">
                            {thumb?.url ? (
                              thumb.type === "video" ? (
                                <video
                                  src={thumb.url}
                                  muted
                                  controls
                                  playsInline
                                  className="w-full h-full object-contain"
                                />
                              ) : (
                                <AutoResizeImage
                                  src={thumb.url}
                                  alt={proj.title}
                                  caption={proj.summary}
                                  gallery={projectImages}
                                  fitMode="contain"
                                  containerClassName="w-full h-full"
                                  expandButtonPosition="top-right"
                                />
                              )
                            ) : (
                              <ImageIcon className="w-7 h-7 text-gray-400" aria-hidden="true" />
                            )}
                            <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-[#0B0C10]/85 border border-white/10 px-2.5 py-0.5 text-[10px] font-semibold text-violet-300">
                              {proj.category}
                            </span>
                          </div>

                          <div className="p-4 sm:p-5 space-y-2">
                            <h3 className="font-display text-base sm:text-lg font-bold text-white">
                              {proj.title}
                            </h3>
                            <p className="text-xs text-gray-400 leading-relaxed">
                              {proj.summary}
                            </p>
                          </div>
                        </div>

                        <div className="px-4 sm:px-5 pb-4 pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            onClick={() => openBuildFromProject(proj)}
                          >
                            <Rocket className="w-3.5 h-3.5" aria-hidden="true" />
                            Send Request to Build
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => {
                              setSelectedProjectId(proj.id);
                              setFeedbackModalOpen(true);
                            }}
                          >
                            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                            Leave Review
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2B. READ-ONLY ENTERPRISE PRODUCTS CATALOG */}
          {activeTab === "products" && (
            <div className="rounded-3xl overflow-hidden border border-white/[0.08]">
              <ProductsShowcase
                products={products}
                paymentSettings={paymentSettings}
              />
            </div>
          )}

          {/* 3. TRACK REQUESTS */}
          {activeTab === "inquiries" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    My Project Requests
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400 break-words">
                    Requests under{" "}
                    <span className="text-violet-300 break-all">{user?.email}</span>{" "}
                    route directly to Admin for execution or team assignment.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => openCustomRequest()}
                  className="w-full sm:w-auto"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Submit Custom Request
                </Button>
              </div>

              {leads.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center space-y-3">
                  <Inbox className="w-8 h-8 text-violet-400 mx-auto" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    No Project Requests Yet
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                    Browse our categorized services or portfolio projects to send a
                    build request, or submit a custom request for a new idea.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {leads.map((lead) => {
                    const deliveredCount = deliverables.filter(
                      (d) => d.targetId === lead.id && d.status === "sent_to_client"
                    ).length;

                    return (
                      <div
                        key={lead.id}
                        className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                                lead.requestType === "existing_project"
                                  ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-200"
                                  : "border-violet-500/40 bg-violet-600/20 text-violet-200"
                              }`}
                            >
                              {lead.requestType === "existing_project"
                                ? "Build Request"
                                : "Custom Request"}
                            </span>
                            {lead.serviceTitles?.map((title, idx) => (
                              <span
                                key={`${lead.id}-svc-${idx}`}
                                className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-medium text-gray-200"
                              >
                                {title}
                              </span>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {deliveredCount > 0 && (
                              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                                Verified Output Delivered ({deliveredCount})
                              </span>
                            )}
                            <span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-xs font-semibold capitalize text-emerald-300">
                              Status: {lead.status.replace("_", " ")}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm text-gray-200 whitespace-pre-wrap">
                          {lead.requirements}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06] text-xs text-gray-400">
                          <div className="flex flex-wrap gap-4">
                            {lead.budget && <span>Budget: {lead.budget}</span>}
                            {lead.timeline && <span>Timeline: {lead.timeline}</span>}
                            <span>
                              Submitted: {new Date(lead.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <Button
                            variant="outline"
                            size="xs"
                            onClick={() => {
                              setActiveThreadId(`lead:${lead.id}`);
                              setActiveTab("messages");
                            }}
                          >
                            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                            Open Message Box
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. REAL-TIME MESSAGE BOX & VERIFIED DELIVERABLES INBOX */}
          {activeTab === "messages" && (
            <SectionErrorBoundary sectionName="Client Message Box">
              <ProjectMessagingHub
                currentUserEmail={user?.email || ""}
                currentUserRole="client"
                threads={messageThreads}
                deliverables={deliverables}
                initialThreadId={activeThreadId}
                rulesFallback={rulesFallbackNotice}
                title="Client Message Box & Project Chat"
                subtitle="View Admin-verified project deliverables and chat directly with Admins and assigned Team Members."
              />
            </SectionErrorBoundary>
          )}

          {/* 5. MY REVIEWS */}
          {activeTab === "reviews" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    My Feedback &amp; Moderation Status
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400">
                    Reviews update automatically as soon as an Admin moderates them.
                  </p>
                </div>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setSelectedProjectId(undefined);
                    setFeedbackModalOpen(true);
                  }}
                  className="w-full sm:w-auto"
                >
                  <MessageSquarePlus className="w-4 h-4" aria-hidden="true" />
                  Write a Review
                </Button>
              </div>

              {myFeedback.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center text-sm text-gray-400">
                  You haven&apos;t submitted any project reviews yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {myFeedback.map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {fb.projectTitle}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                              fb.status === "approved"
                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                : fb.status === "rejected"
                                  ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                            }`}
                          >
                            {fb.status}
                          </span>
                        </div>
                        <Button
                          variant="destructive"
                          size="xs"
                          loading={deletingFeedbackId === fb.id}
                          onClick={() => deleteMyFeedback(fb.id)}
                          aria-label={`Delete review for ${fb.projectTitle}`}
                          title="Delete review"
                        >
                          {deletingFeedbackId !== fb.id && (
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </Button>
                      </div>
                      <div className="flex items-center gap-1">
                        {Array.from({ length: fb.rating }).map((_, idx) => (
                          <Star
                            key={idx}
                            className="w-3.5 h-3.5 text-amber-400 fill-amber-400"
                          />
                        ))}
                      </div>
                      <p className="text-sm text-gray-200">&ldquo;{fb.comment}&rdquo;</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. ACCOUNT & SETTINGS */}
          {activeTab === "settings" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Account &amp; Settings
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Manage your signed-in client session and jump back to studio
                  services anytime.
                </p>
              </div>

              <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-gray-400">
                      Signed-in Name
                    </p>
                    <p className="text-sm font-semibold text-white mt-1 truncate">
                      {user?.displayName || "Client"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-gray-400">
                      Email Address
                    </p>
                    <p className="text-sm font-semibold text-violet-300 mt-1 break-all">
                      {user?.email}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-gray-400">
                      Account Role
                    </p>
                    <p className="text-sm font-semibold text-emerald-300 uppercase mt-1">
                      {user?.role}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-gray-400">
                      Verified Deliveries &amp; Requests
                    </p>
                    <p className="text-sm font-semibold text-white mt-1">
                      {leads.length} Requests · {deliverables.length} Deliveries
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                        <Link2 className="w-4 h-4 text-violet-400" aria-hidden="true" />
                        Connected Sign-In Methods
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Sign in seamlessly using Google or Email OTP under the same account.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(user?.linkedProviders || ["email-otp"]).map((pid) => (
                        <span
                          key={pid}
                          className="rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300"
                        >
                          {pid === "google.com"
                            ? "Google Linked"
                            : "Email OTP Verified"}
                        </span>
                      ))}
                    </div>
                  </div>

                  {linkError && (
                    <div
                      role="alert"
                      aria-live="assertive"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
                    >
                      {linkError}
                    </div>
                  )}
                  {linkMessage && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200"
                    >
                      {linkMessage}
                    </div>
                  )}

                  {!(user?.linkedProviders || []).includes("google.com") && (
                    <div>
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={linkingProvider}
                        onClick={handleLinkGoogle}
                      >
                        Link Google Account
                      </Button>
                    </div>
                  )}
                </div>

                {/* Email Preferences & Self-Service Privacy Controls */}
                <div className="rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white">
                        Promotional Email Preferences
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        Essential OTPs and verified deliverable notices are always delivered.
                      </p>
                    </div>
                    <Button
                      variant={marketingOptOut ? "primary" : "secondary"}
                      size="xs"
                      loading={savingEmailPref}
                      onClick={() => handleToggleMarketingOptOut(!marketingOptOut)}
                    >
                      {marketingOptOut
                        ? "Opt Back In to Announcements"
                        : "Unsubscribe from Announcements"}
                    </Button>
                  </div>

                  <div className="border-t border-white/[0.06] pt-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-rose-200">
                        Delete Account &amp; Personal Data
                      </p>
                      <div className="flex items-center gap-3 text-[11px]">
                        <Link href="/privacy" className="text-violet-300 hover:underline">
                          Privacy Policy
                        </Link>
                        <Link href="/terms" className="text-violet-300 hover:underline">
                          Terms
                        </Link>
                      </div>
                    </div>
                    {user?.role === "admin" ? (
                      <p className="text-[11px] text-gray-400">
                        Active Admin accounts cannot self-delete directly. Demote your Admin role first via the Admin Panel before removing an account.
                      </p>
                    ) : (
                      <form onSubmit={handleDeleteMyAccount} className="space-y-2.5">
                        <p className="text-[11px] text-gray-400">
                          Permanently deletes your OMNIFORGE user profile, login access, and reviews, and anonymizes contact details on past project records. Type{" "}
                          <code className="text-rose-300">DELETE MY ACCOUNT</code> to confirm:
                        </p>
                        {deleteError && (
                          <div
                            role="alert"
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-[11px] text-rose-300"
                          >
                            {deleteError}
                          </div>
                        )}
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label="Type DELETE MY ACCOUNT to confirm"
                            value={deleteConfirmText}
                            onChange={(e) => setDeleteConfirmText(e.target.value)}
                            placeholder="DELETE MY ACCOUNT"
                            className="flex-1 rounded-xl border border-rose-500/25 bg-[#11131A] px-3 py-2 text-xs text-white placeholder:text-gray-500 focus:border-rose-400 focus:outline-none"
                          />
                          <Button
                            type="submit"
                            variant="destructive"
                            size="sm"
                            loading={deletingAccount}
                            disabled={deleteConfirmText.trim().toUpperCase() !== "DELETE MY ACCOUNT"}
                          >
                            Delete My Account
                          </Button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <Link
                    href="/#services"
                    className={buttonClasses({ variant: "primary", size: "md" })}
                  >
                    Explore Home Services
                    <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                  <Button
                    variant="destructive"
                    size="md"
                    onClick={() => signOut()}
                  >
                    Sign Out
                  </Button>
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#11131A]/60 px-4 py-3 text-xs text-gray-400">
            <span>Showing up to {queryLimit} items per section.</span>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setQueryLimit((prev) => prev + 15)}
            >
              Load More (+15)
            </Button>
          </div>
        </>
      )}

      <HireUsModal
        open={hireModalOpen}
        onClose={() => {
          setHireModalOpen(false);
          if (rulesFallbackNotice) void loadFallbackFromApi();
        }}
        services={services}
        requestType={hireConfig.requestType}
        preselectedServiceId={hireConfig.serviceId}
        preselectedSubject={hireConfig.preselectedSubject}
        referenceProjectId={hireConfig.referenceProjectId}
        referenceProjectTitle={hireConfig.referenceProjectTitle}
      />

      <FeedbackModal
        open={feedbackModalOpen}
        onClose={() => setFeedbackModalOpen(false)}
        projects={projects}
        preselectedProjectId={selectedProjectId}
        onSubmitted={() => {
          if (user) {
            clearLocalCacheKeys([`client_feedback_${user.email}_${queryLimit}`]);
            void loadMyFeedback(true);
          }
        }}
      />
    </DashboardShell>
  );
}

export default function ClientPage() {
  return (
    <RoleGuard allowedRoles={CLIENT_ALLOWED_ROLES}>
      <Suspense fallback={null}>
        <ClientPortalContent />
      </Suspense>
    </RoleGuard>
  );
}
