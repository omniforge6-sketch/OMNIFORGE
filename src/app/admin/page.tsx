"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  BellRing,
  Database,
  FolderKanban,
  Inbox,
  IndianRupee,
  Layers,
  LayoutDashboard,
  Loader2,
  Megaphone,
  MessageSquare,
  MessageSquareQuote,
  Package,
  RefreshCw,
  Share2,
  Shield,
  ShieldCheck,
  Sparkles,
  UsersRound,
  Wand2,
} from "lucide-react";
import { collection, limit, orderBy, query } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { DashboardCardsSkeleton } from "@/components/Skeletons";
import { Button } from "@/components/ui/Button";
import type { ThreadSummaryItem } from "@/components/messaging/ProjectMessagingHub";

const TabFallback = () => <DashboardCardsSkeleton cards={3} />;

const AdminServicesManager = dynamic(
  () => import("@/components/admin/AdminServicesManager").then((m) => m.AdminServicesManager),
  { loading: TabFallback }
);
const AdminProductsManager = dynamic(
  () => import("@/components/admin/AdminProductsManager").then((m) => m.AdminProductsManager),
  { loading: TabFallback }
);
const AdminPaymentsManager = dynamic(
  () => import("@/components/admin/AdminPaymentsManager").then((m) => m.AdminPaymentsManager),
  { loading: TabFallback }
);
const AdminPortfolioManager = dynamic(
  () => import("@/components/admin/AdminPortfolioManager").then((m) => m.AdminPortfolioManager),
  { loading: TabFallback }
);
const AdminBroadcastManager = dynamic(
  () => import("@/components/admin/AdminBroadcastManager").then((m) => m.AdminBroadcastManager),
  { loading: TabFallback }
);
const AdminRolesManager = dynamic(
  () => import("@/components/admin/AdminRolesManager").then((m) => m.AdminRolesManager),
  { loading: TabFallback }
);
const AdminTeamManager = dynamic(
  () => import("@/components/admin/AdminTeamManager").then((m) => m.AdminTeamManager),
  { loading: TabFallback }
);
const AdminLeadsManager = dynamic(
  () => import("@/components/admin/AdminLeadsManager").then((m) => m.AdminLeadsManager),
  { loading: TabFallback }
);
const AdminVerificationManager = dynamic(
  () => import("@/components/admin/AdminVerificationManager").then((m) => m.AdminVerificationManager),
  { loading: TabFallback }
);
const AdminApprovalsManager = dynamic(
  () => import("@/components/admin/AdminApprovalsManager").then((m) => m.AdminApprovalsManager),
  { loading: TabFallback }
);
const AdminSocialManager = dynamic(
  () => import("@/components/admin/AdminSocialManager").then((m) => m.AdminSocialManager),
  { loading: TabFallback }
);
const AdminFeedbackAndSettings = dynamic(
  () => import("@/components/admin/AdminFeedbackAndSettings").then((m) => m.AdminFeedbackAndSettings),
  { loading: TabFallback }
);
const AdminDesignStudio = dynamic(
  () => import("@/components/admin/AdminDesignStudio").then((m) => m.AdminDesignStudio),
  { loading: TabFallback }
);
const AdminMfaSettings = dynamic(
  () => import("@/components/admin/AdminMfaSettings").then((m) => m.AdminMfaSettings),
  { loading: TabFallback }
);
const ProjectMessagingHub = dynamic(
  () => import("@/components/messaging/ProjectMessagingHub").then((m) => m.ProjectMessagingHub),
  { loading: TabFallback }
);
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  clearLocalCacheKeys,
  fetchDocCachedFirst,
  fetchQueryCachedFirst,
  normalizeDeliverable,
  normalizeFeedback,
  normalizeLead,
  normalizeProduct,
  normalizeProject,
  normalizeService,
  normalizeSiteSettings,
  readLocalCache,
  sortByCreatedDesc,
  sortProducts,
  sortServices,
  subscribeQueryDeduped,
  writeLocalCache,
} from "@/lib/firebase/realtime";
import type {
  AdminNotificationItem,
  AppUser,
  BroadcastItem,
  DeliverableSubmission,
  FeedbackItem,
  LeadItem,
  ProductItem,
  ProductOrderItem,
  ProjectItem,
  RoleAssignment,
  ServiceItem,
  SiteSettings,
  TeamMemberItem,
  UserRole,
} from "@/types/domain";

const ADMIN_ALLOWED_ROLES: UserRole[] = ["admin"];
const VALID_ADMIN_TABS = new Set([
  "overview",
  "approvals",
  "services",
  "portfolio",
  "leads",
  "verification",
  "messages",
  "products",
  "payments",
  "social",
  "notify",
  "team",
  "roles",
  "feedback",
  "design",
]);

function AdminDashboardContent() {
  const { user, firebaseUser } = useAuth();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab") || "overview";
  const initialTab = VALID_ADMIN_TABS.has(rawTab) ? rawTab : "overview";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [preselectedNotifyServiceId, setPreselectedNotifyServiceId] = useState<
    string | null
  >(null);
  const [queryLimit, setQueryLimit] = useState(15);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [orders, setOrders] = useState<ProductOrderItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableSubmission[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberItem[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastItem[]>([]);
  const [adminNotifications, setAdminNotifications] = useState<AdminNotificationItem[]>([]);
  const [notificationsFallbackApi, setNotificationsFallbackApi] = useState(false);
  const [broadcastsFallbackApi, setBroadcastsFallbackApi] = useState(false);
  const [deliverablesFallbackApi, setDeliverablesFallbackApi] = useState(false);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [error, setError] = useState("");
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);
  const rulesFallbackRef = useRef(false);
  const notifStampRef = useRef<string>("");
  const userEmail = user?.email || "";
  const firebaseUid = firebaseUser?.uid || "";

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab && VALID_ADMIN_TABS.has(paramTab)) {
      setActiveTab(paramTab);
    }
  }, [searchParams]);

  const loadDeliverablesFromApi = useCallback(async () => {
    try {
      const res = await authFetch(`/api/deliverables?limit=${queryLimit}`);
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.deliverables)) {
        setDeliverables(
          (data.deliverables as DeliverableSubmission[]).map(normalizeDeliverable)
        );
      }
    } catch {
      // Ignore secondary fetch failures
    }
  }, [queryLimit]);

  const loadBroadcastsFromApi = useCallback(async () => {
    try {
      const res = await authFetch("/api/admin/notify");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.broadcasts)) {
        setBroadcasts(data.broadcasts as BroadcastItem[]);
      }
    } catch {
      // Ignore secondary fetch failures
    }
  }, []);

  const loadNotificationsFromApi = useCallback(async () => {
    try {
      const res = await authFetch("/api/admin/notifications?limit=25");
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.notifications)) {
        setAdminNotifications(data.notifications as AdminNotificationItem[]);
      }
    } catch {
      // Ignore secondary notification fetch failures
    }
  }, []);

  const loadTeamFromApi = useCallback(async () => {
    try {
      const res = await authFetch("/api/team?all=true");
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.members)) {
        setTeamMembers(data.members as TeamMemberItem[]);
      }
    } catch {
      // Ignore secondary team directory fetch failures
    }
  }, []);

  const loadOrdersFromApi = useCallback(async () => {
    try {
      const res = await authFetch(`/api/orders?limit=${Math.max(queryLimit, 50)}`);
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.orders)) {
        setOrders(data.orders as ProductOrderItem[]);
      }
    } catch {
      // Ignore secondary orders fetch failures
    }
  }, [queryLimit]);

  const loadFallbackFromApi = useCallback(async () => {
    try {
      setError("");
      const [
        svcRes,
        prodRes,
        projRes,
        leadsRes,
        delivRes,
        fbRes,
        rolesRes,
        setRes,
        notifyRes,
        alertsRes,
      ] = await Promise.all([
        authFetch(`/api/services?all=true&limit=${queryLimit}`),
        authFetch(`/api/products?all=true&limit=${queryLimit}`),
        authFetch(`/api/projects?all=true&limit=${queryLimit}`),
        authFetch(`/api/leads?limit=${queryLimit}`),
        authFetch(`/api/deliverables?limit=${queryLimit}`),
        authFetch(`/api/feedback?scope=all&limit=${queryLimit}`),
        authFetch(`/api/admin/roles?limit=${Math.max(queryLimit, 30)}`),
        authFetch("/api/admin/settings"),
        authFetch(`/api/admin/notify?limit=15`),
        authFetch("/api/admin/notifications?limit=25"),
      ]);

      const [
        svcData,
        prodData,
        projData,
        leadsData,
        delivData,
        fbData,
        rolesData,
        setData,
        notifyData,
        alertsData,
      ] = await Promise.all([
        svcRes.json().catch(() => ({})),
        prodRes.json().catch(() => ({})),
        projRes.json().catch(() => ({})),
        leadsRes.json().catch(() => ({})),
        delivRes.json().catch(() => ({})),
        fbRes.json().catch(() => ({})),
        rolesRes.json().catch(() => ({})),
        setRes.json().catch(() => ({})),
        notifyRes.json().catch(() => ({})),
        alertsRes.json().catch(() => ({})),
      ]);

      const failedRes = [svcRes, prodRes, projRes, leadsRes, rolesRes, setRes].find(
        (r) => !r.ok
      );
      if (failedRes && !svcRes.ok && !leadsRes.ok) {
        throw new Error(
          svcData?.error || leadsData?.error || "Failed to load admin workspace."
        );
      }

      if (svcRes.ok) setServices(sortServices((svcData.services || []).map(normalizeService)));
      if (prodRes.ok) setProducts(sortProducts((prodData.products || []).map(normalizeProduct)));
      if (projRes.ok) setProjects((projData.projects || []).map(normalizeProject));
      if (leadsRes.ok) setLeads((leadsData.leads || []).map(normalizeLead));
      if (delivRes.ok) {
        setDeliverables(
          (delivData.deliverables || []).map(normalizeDeliverable)
        );
      }
      if (fbRes.ok) setFeedback((fbData.feedback || []).map(normalizeFeedback));
      if (rolesRes.ok) {
        setAssignments(rolesData.assignments || []);
        setUsers(rolesData.users || []);
      }
      if (notifyRes.ok) setBroadcasts(notifyData.broadcasts || []);
      if (alertsRes.ok) setAdminNotifications(alertsData.notifications || []);
      if (setRes.ok && setData.settings) setSettings(normalizeSiteSettings(setData.settings));
      await Promise.all([loadTeamFromApi(), loadOrdersFromApi()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, [queryLimit, loadTeamFromApi, loadOrdersFromApi]);

  const fetchStaticCatalog = useCallback(
    async (forceServer = false) => {
      const db = getFirebaseDb();
      if (!db || rulesFallbackRef.current) {
        await loadFallbackFromApi();
        return;
      }

      const [svcItems, projItems, prodItems, roleItems, fbItems, userItems, rawSettings] =
        await Promise.all([
          fetchQueryCachedFirst<ServiceItem>(
            query(collection(db, "services"), orderBy("order", "asc"), limit(Math.max(queryLimit, 20))),
            `admin_services_${queryLimit}`,
            { forceServer }
          ),
          fetchQueryCachedFirst<ProjectItem>(
            query(collection(db, "projects"), orderBy("createdAt", "desc"), limit(queryLimit)),
            `admin_projects_${queryLimit}`,
            { forceServer }
          ),
          fetchQueryCachedFirst<ProductItem>(
            query(collection(db, "products"), orderBy("order", "asc"), limit(queryLimit)),
            `admin_products_${queryLimit}`,
            { forceServer }
          ),
          fetchQueryCachedFirst<RoleAssignment & { id?: string }>(
            query(collection(db, "role_assignments"), limit(30)),
            "admin_roles_30",
            { forceServer }
          ),
          fetchQueryCachedFirst<FeedbackItem>(
            query(collection(db, "feedback"), orderBy("createdAt", "desc"), limit(queryLimit)),
            `admin_feedback_${queryLimit}`,
            { forceServer }
          ),
          fetchQueryCachedFirst<AppUser & { id?: string }>(
            query(collection(db, "users"), limit(Math.max(queryLimit, 25))),
            `admin_users_${queryLimit}`,
            { forceServer }
          ),
          fetchDocCachedFirst<Partial<SiteSettings>>(
            "site_settings",
            "main",
            "admin_settings_main",
            { forceServer }
          ),
        ]);

      setServices(sortServices(svcItems.map(normalizeService)));
      setProjects(sortByCreatedDesc(projItems.map(normalizeProject)));
      setProducts(sortProducts(prodItems.map(normalizeProduct)));
      setAssignments(
        roleItems
          .map((item) => ({
            ...item,
            email: (item.email || item.id || "").toLowerCase(),
          }))
          .sort((a, b) =>
            String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
          )
      );
      setFeedback(sortByCreatedDesc(fbItems.map(normalizeFeedback)));
      setUsers(
        userItems
          .map((item) => ({ ...item, uid: item.uid || item.id || "" }))
          .sort((a, b) =>
            String(b.lastLoginAt || "").localeCompare(String(a.lastLoginAt || ""))
          )
      );
      if (rawSettings) setSettings(normalizeSiteSettings(rawSettings));
      await Promise.all([loadTeamFromApi(), loadOrdersFromApi()]);
    },
    [queryLimit, loadFallbackFromApi, loadTeamFromApi, loadOrdersFromApi]
  );

  // Lazy fetch broadcasts or refresh tab-specific API fallback
  const fetchTabSecondaryData = useCallback(
    async (tab: string, forceServer = false) => {
      const db = getFirebaseDb();
      if (!db || rulesFallbackRef.current) return;

      if (tab === "notify") {
        try {
          const bcItems = await fetchQueryCachedFirst<BroadcastItem>(
            query(collection(db, "broadcasts"), orderBy("createdAt", "desc"), limit(15)),
            "admin_broadcasts_15",
            { forceServer }
          );
          setBroadcasts(sortByCreatedDesc(bcItems));
        } catch {
          setBroadcastsFallbackApi(true);
          void loadBroadcastsFromApi();
        }
      }
    },
    [loadBroadcastsFromApi]
  );

  useEffect(() => {
    if (!userEmail) {
      setLoading(false);
      return;
    }

    const cachedLeads = readLocalCache<LeadItem[]>(`admin_leads_${queryLimit}`);
    if (cachedLeads) {
      setLeads(cachedLeads);
      setLoading(false);
    }

    const db = getFirebaseDb();
    if (!db || !firebaseUid || rulesFallbackNotice) {
      void loadFallbackFromApi();
      return;
    }

    let cancelled = false;
    let fallbackTriggered = false;
    let settled = false;

    const finish = () => {
      settled = true;
      if (!cancelled) setLoading(false);
    };

    const watchdogTimer = window.setTimeout(() => {
      if (cancelled || settled) return;
      if (!fallbackTriggered) {
        fallbackTriggered = true;
        void loadFallbackFromApi().finally(finish);
      } else {
        finish();
      }
    }, 8000);

    const handleListenerError = (err: { code?: string; message?: string }) => {
      if (cancelled) return;
      if (err?.code === "permission-denied" && !fallbackTriggered) {
        fallbackTriggered = true;
        rulesFallbackRef.current = true;
        setRulesFallbackNotice(true);
        void loadFallbackFromApi().finally(finish);
        return;
      }
      finish();
    };

    // Only 2 deduped real-time streams for live workflow queues (leads & verification deliverables)
    const unsubLeads = subscribeQueryDeduped<LeadItem>(
      `admin_leads_${queryLimit}`,
      query(collection(db, "leads"), orderBy("createdAt", "desc"), limit(queryLimit)),
      (items) => {
        if (!cancelled) {
          const sorted = sortByCreatedDesc(items.map(normalizeLead));
          setLeads(sorted);
          writeLocalCache(`admin_leads_${queryLimit}`, sorted);
          finish();
        }
      },
      handleListenerError
    );

    const unsubDeliverables = subscribeQueryDeduped<DeliverableSubmission>(
      `admin_deliverables_${queryLimit}`,
      query(collection(db, "deliverables"), orderBy("createdAt", "desc"), limit(queryLimit)),
      (items) => {
        if (!cancelled) {
          setDeliverables(sortByCreatedDesc(items.map(normalizeDeliverable)));
        }
      },
      () => {
        if (!cancelled) {
          setDeliverablesFallbackApi(true);
          void loadDeliverablesFromApi();
        }
      }
    );

    const unsubNotifications = subscribeQueryDeduped<AdminNotificationItem>(
      "admin_notifications_25",
      query(collection(db, "admin_notifications"), orderBy("createdAt", "desc"), limit(25)),
      (items) => {
        if (cancelled) return;
        const sorted = sortByCreatedDesc(items);
        setAdminNotifications(sorted);
        const latestStamp = sorted.map((n) => `${n.id}:${n.updatedAt}`).join("|");
        if (notifStampRef.current && latestStamp !== notifStampRef.current) {
          void fetchStaticCatalog(true);
        }
        notifStampRef.current = latestStamp;
      },
      () => {
        if (!cancelled) {
          setNotificationsFallbackApi(true);
          void loadNotificationsFromApi();
        }
      }
    );

    // Fetch catalog, settings, roles, feedback, users via cache-first getDocs
    void fetchStaticCatalog(false)
      .catch((err) => {
        handleListenerError(err as { code?: string });
      })
      .finally(finish);

    return () => {
      cancelled = true;
      window.clearTimeout(watchdogTimer);
      unsubLeads();
      unsubDeliverables();
      unsubNotifications();
    };
  }, [
    userEmail,
    firebaseUid,
    queryLimit,
    rulesFallbackNotice,
    loadFallbackFromApi,
    loadDeliverablesFromApi,
    loadNotificationsFromApi,
    fetchStaticCatalog,
  ]);

  useEffect(() => {
    if (!userEmail) return;
    void fetchTabSecondaryData(activeTab, false);
  }, [activeTab, userEmail, fetchTabSecondaryData]);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    setError("");
    try {
      clearLocalCacheKeys([
        `admin_services_${queryLimit}`,
        `admin_projects_${queryLimit}`,
        `admin_products_${queryLimit}`,
        "admin_roles_30",
        "admin_settings_main",
        `admin_feedback_${queryLimit}`,
        `admin_users_${queryLimit}`,
        `admin_leads_${queryLimit}`,
        "admin_broadcasts_15",
      ]);

      if (rulesFallbackRef.current) {
        await loadFallbackFromApi();
        return;
      }
      await Promise.all([
        fetchStaticCatalog(true),
        fetchTabSecondaryData(activeTab, true),
        loadTeamFromApi(),
        broadcastsFallbackApi ? loadBroadcastsFromApi() : Promise.resolve(),
        deliverablesFallbackApi ? loadDeliverablesFromApi() : Promise.resolve(),
        notificationsFallbackApi ? loadNotificationsFromApi() : Promise.resolve(),
      ]);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to refresh admin workspace."
      );
    } finally {
      setRefreshing(false);
    }
  }, [
    queryLimit,
    activeTab,
    broadcastsFallbackApi,
    deliverablesFallbackApi,
    notificationsFallbackApi,
    loadFallbackFromApi,
    fetchStaticCatalog,
    fetchTabSecondaryData,
    loadBroadcastsFromApi,
    loadDeliverablesFromApi,
    loadNotificationsFromApi,
    loadTeamFromApi,
  ]);

  async function handleSeedStarter() {
    setSeeding(true);
    setError("");
    try {
      const res = await authFetch("/api/admin/seed", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Failed to seed starter data.");
      }
      await handleRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to seed starter catalog."
      );
    } finally {
      setSeeding(false);
    }
  }

  const admins = assignments.filter((a) => a.role === "admin" && a.active !== false);
  const members = assignments.filter((a) => a.role === "member" && a.active !== false);
  const activeClientCount = users.filter(
    (u) => (!u.role || u.role === "client") && u.email
  ).length;
  const pendingFeedbackCount = feedback.filter((f) => f.status === "pending").length;
  const newLeadsCount = leads.filter((l) => l.status === "new").length;
  const pendingVerifyCount = deliverables.filter(
    (d) => d.status === "pending_verification" || d.status === "verified"
  ).length;
  const pendingApprovalsCount =
    services.filter((s) => s.approvalStatus === "pending").length +
    products.filter((p) => p.approvalStatus === "pending").length +
    projects.filter((p) => p.approvalStatus === "pending").length;
  const unreadNotifCount = adminNotifications.filter(
    (n) => n.status === "unread"
  ).length;
  const activeSocialCount = (settings.socialLinks || []).filter(
    (s) => s.active !== false && s.url
  ).length;

  const messageThreads = useMemo<ThreadSummaryItem[]>(() => {
    const leadThreads: ThreadSummaryItem[] = leads.map((l) => ({
      threadId: `lead:${l.id}`,
      targetType: "lead",
      targetId: l.id,
      title:
        l.referenceProjectTitle ||
        l.serviceTitles?.join(", ") ||
        `${l.clientName} Request`,
      subtitle: `${l.clientName} · ${l.requestType === "existing_project" ? "Build Request" : "Custom"}`,
      clientEmail: l.clientEmail,
      status: l.status,
    }));
    const projectThreads: ThreadSummaryItem[] = projects.map((p) => ({
      threadId: `project:${p.id}`,
      targetType: "project",
      targetId: p.id,
      title: p.title,
      subtitle: `${p.category} Portfolio Build`,
      clientEmail: "",
      status: p.status,
    }));
    return [...leadThreads, ...projectThreads];
  }, [leads, projects]);

  const tabs: DashboardTabItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: "leads",
      label: "Hire Us Leads",
      icon: <Inbox className="w-4 h-4" />,
      badge: newLeadsCount,
    },
    {
      id: "approvals",
      label: "Member Approvals",
      icon: <BellRing className="w-4 h-4" />,
      badge: pendingApprovalsCount || unreadNotifCount,
    },
    {
      id: "verification",
      label: "Verification",
      icon: <ShieldCheck className="w-4 h-4" />,
      badge: pendingVerifyCount,
    },
    {
      id: "messages",
      label: "Messages",
      icon: <MessageSquare className="w-4 h-4" />,
      badge: messageThreads.length,
    },
    {
      id: "services",
      label: "Services",
      icon: <Layers className="w-4 h-4" />,
    },
    {
      id: "portfolio",
      label: "Portfolio",
      icon: <FolderKanban className="w-4 h-4" />,
    },
    {
      id: "products",
      label: "Our Products",
      icon: <Package className="w-4 h-4" />,
      badge: products.length,
    },
    {
      id: "payments",
      label: "Payment & Orders",
      icon: <IndianRupee className="w-4 h-4" />,
      badge: orders.filter((o) => o.status === "pending_verification").length,
    },
    {
      id: "social",
      label: "Social Media",
      icon: <Share2 className="w-4 h-4" />,
      badge: activeSocialCount,
    },
    {
      id: "notify",
      label: "Notify Clients",
      icon: <Megaphone className="w-4 h-4" />,
      badge: activeClientCount,
    },
    {
      id: "team",
      label: "Team Page",
      icon: <UsersRound className="w-4 h-4" />,
      badge: teamMembers.filter((m) => m.active !== false).length,
    },
    {
      id: "roles",
      label: "Admin & Member Lists",
      icon: <Shield className="w-4 h-4" />,
    },
    {
      id: "feedback",
      label: "Feedback & Site",
      icon: <MessageSquareQuote className="w-4 h-4" />,
      badge: pendingFeedbackCount,
    },
    {
      id: "design",
      label: "Design Studio",
      icon: <Wand2 className="w-4 h-4" />,
    },
  ];

  return (
    <DashboardShell
      title="Admin Control Center"
      subtitle="Manage services, projects, client requests, team roles, and site appearance"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            loading={refreshing}
            onClick={() => void handleRefresh()}
            title="Refresh latest workspace data"
          >
            {!refreshing && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">Refresh</span>
          </Button>
        </div>
      }
    >
      {rulesFallbackNotice && (
        <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Using standard API sync mode. Click Refresh anytime to load the latest updates.
        </div>
      )}

      {!loading && pendingApprovalsCount > 0 && activeTab !== "approvals" && (
        <div className="mb-5 rounded-2xl border border-violet-500/40 bg-violet-600/15 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-violet-100">
            <BellRing className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-white">
                {pendingApprovalsCount} Member Submission
                {pendingApprovalsCount === 1 ? "" : "s"} Awaiting Admin Approval
              </p>
              <p className="text-gray-300 mt-0.5">
                New member-submitted Services, Products, or Projects stay hidden
                from the website until you edit and approve them.
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            size="xs"
            onClick={() => setActiveTab("approvals")}
          >
            Review, Edit &amp; Approve &rarr;
          </Button>
        </div>
      )}

      {loading ? (
        <DashboardCardsSkeleton cards={4} />
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300 flex flex-wrap items-center justify-between gap-4"
        >
          <span>{error}</span>
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void handleRefresh()}
          >
            Retry
          </Button>
        </div>
      ) : (
        <>
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {[
                  {
                    label: "Live Services",
                    value: services.length,
                    tab: "services",
                  },
                  {
                    label: "Enterprise Products",
                    value: products.length,
                    tab: "products",
                  },
                  {
                    label: "Portfolio Builds",
                    value: projects.length,
                    tab: "portfolio",
                  },
                  {
                    label: "Client Leads",
                    value: leads.length,
                    tab: "leads",
                  },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => setActiveTab(kpi.tab)}
                    className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] hover:border-violet-500/50 p-3 sm:p-5 text-left transition cursor-pointer"
                  >
                    <p className="text-[11px] sm:text-xs text-gray-400">{kpi.label}</p>
                    <p className="mt-1 sm:mt-2 font-display text-xl sm:text-3xl font-bold text-white tabular-nums">
                      {kpi.value}
                    </p>
                  </button>
                ))}
              </div>

              {services.length === 0 && projects.length === 0 && (
                <div className="rounded-3xl border border-violet-500/30 bg-violet-600/10 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Database className="w-4 h-4 text-violet-400" />
                      Your Service Catalog is Empty
                    </div>
                    <p className="text-xs text-gray-300">
                      Create services from scratch, or load editable starter
                      services (IoT, Web Development, Video Editing, Room Decoration)
                      in one click.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={seeding}
                    onClick={handleSeedStarter}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white shrink-0 transition cursor-pointer"
                  >
                    {seeding ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    Load Starter Services
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
                <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-white">
                      Recent &ldquo;Hire Us&rdquo; Leads
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab("leads")}
                      className="text-xs text-violet-300 hover:text-violet-200"
                    >
                      View all →
                    </button>
                  </div>
                  {leads.length === 0 ? (
                    <p className="text-xs text-gray-400">No client inquiries yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {leads.slice(0, 4).map((lead) => (
                        <div
                          key={lead.id}
                          className="rounded-xl border border-white/[0.06] bg-[#0B0C10] p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">
                              {lead.clientName} · {lead.clientEmail}
                            </p>
                            <p className="text-[11px] text-gray-400 truncate">
                              {lead.serviceTitles?.join(", ") || "Custom brief"}
                            </p>
                          </div>
                          <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] text-violet-300 capitalize shrink-0">
                            {lead.status.replace("_", " ")}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-base font-bold text-white">
                      Active Admin & Member Roster
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab("roles")}
                      className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
                    >
                      Manage Team &amp; Access →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {assignments.slice(0, 5).map((entry) => (
                      <div
                        key={entry.email}
                        className="rounded-xl border border-white/[0.06] bg-[#0B0C10] p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">
                            {entry.email}
                          </p>
                          <p className="text-[11px] text-gray-400 truncate">
                            {entry.name} · {entry.title}
                          </p>
                        </div>
                        <span className="rounded-full bg-violet-600/20 border border-violet-500/40 px-2.5 py-0.5 text-[10px] font-mono uppercase text-violet-200">
                          {entry.role}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-semibold text-white flex items-center gap-2">
                    <Share2 className="w-4 h-4 text-violet-400" aria-hidden="true" />
                    Social Media Channels ({activeSocialCount} active)
                  </p>
                  <p className="text-[11px] sm:text-xs text-gray-400 mt-0.5">
                    {(settings.socialLinks || [])
                      .filter((s) => s.active !== false)
                      .map((s) => (s.isPlaceholder ? `${s.label} (Soon)` : s.label))
                      .join(" · ") || "No social accounts enabled yet."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("social")}
                  className="text-xs font-medium text-violet-300 hover:text-violet-200 cursor-pointer shrink-0"
                >
                  Customize Social Media →
                </button>
              </div>
            </div>
          )}

          {activeTab === "services" && (
            <AdminServicesManager
              services={services}
              users={users}
              leads={leads}
              onRefresh={handleRefresh}
              onNotifyForService={(svc) => {
                setPreselectedNotifyServiceId(svc.id);
                setActiveTab("notify");
              }}
            />
          )}

          {activeTab === "portfolio" && (
            <AdminPortfolioManager
              projects={projects}
              services={services}
              feedback={feedback}
              members={members}
              onRefresh={handleRefresh}
              onManageRoles={() => setActiveTab("roles")}
            />
          )}

          {activeTab === "products" && (
            <AdminProductsManager
              products={products}
              onRefresh={handleRefresh}
            />
          )}

          {activeTab === "payments" && (
            <SectionErrorBoundary sectionName="Payment & Orders Manager">
              <AdminPaymentsManager
                settings={settings}
                orders={orders}
                onRefresh={handleRefresh}
              />
            </SectionErrorBoundary>
          )}

          {activeTab === "social" && (
            <AdminSocialManager settings={settings} onRefresh={handleRefresh} />
          )}

          {activeTab === "notify" && (
            <AdminBroadcastManager
              users={users}
              leads={leads}
              services={services}
              broadcasts={broadcasts}
              preselectedServiceId={preselectedNotifyServiceId}
              onClearPreselectedService={() => setPreselectedNotifyServiceId(null)}
              onSent={async (created) => {
                if (created) {
                  setBroadcasts((prev) => [
                    created,
                    ...prev.filter((b) => b.id !== created.id),
                  ]);
                }
                await handleRefresh();
              }}
            />
          )}

          {activeTab === "team" && (
            <SectionErrorBoundary sectionName="Team Page Manager">
              <AdminTeamManager
                members={teamMembers}
                assignments={assignments}
                users={users}
                onRefresh={handleRefresh}
              />
            </SectionErrorBoundary>
          )}

          {activeTab === "roles" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-[var(--of-hairline)] bg-[var(--of-surface-1)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-[var(--of-ink-muted)]">
                  Want to display team member photos, descriptions, and pinned leads on{" "}
                  <code className="text-violet-300">/team</code>?
                </span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => setActiveTab("team")}
                >
                  <UsersRound className="w-3.5 h-3.5" aria-hidden="true" />
                  Manage Public Team Page
                </Button>
              </div>
              <AdminMfaSettings />
              <AdminRolesManager
                assignments={assignments}
                users={users}
                onRefresh={handleRefresh}
              />
            </div>
          )}

          {activeTab === "leads" && (
            <AdminLeadsManager
              leads={leads}
              members={members}
              admins={admins}
              currentAdminEmail={user?.email || ""}
              onRefresh={handleRefresh}
              onManageRoles={() => setActiveTab("roles")}
              onOpenThread={(threadId) => {
                setActiveThreadId(threadId);
                setActiveTab("messages");
              }}
            />
          )}

          {activeTab === "approvals" && (
            <AdminApprovalsManager
              services={services}
              products={products}
              projects={projects}
              notifications={adminNotifications}
              onRefresh={handleRefresh}
            />
          )}

          {activeTab === "verification" && (
            <AdminVerificationManager
              deliverables={deliverables}
              onRefresh={handleRefresh}
              onOpenThread={(threadId) => {
                setActiveThreadId(threadId);
                setActiveTab("messages");
              }}
            />
          )}

          {activeTab === "messages" && (
            <SectionErrorBoundary sectionName="Real-Time Message Hub">
              <ProjectMessagingHub
                currentUserEmail={user?.email || ""}
                currentUserRole="admin"
                threads={messageThreads}
                initialThreadId={activeThreadId}
                rulesFallback={rulesFallbackNotice}
                title="Real-Time Project Message Hub (Admin)"
                subtitle="Communicate across any client request or portfolio project and review automated delivery messages."
                onThreadDeleted={async (threadId, mode) => {
                  if (activeThreadId === threadId) {
                    setActiveThreadId(null);
                  }
                  if (mode === "thread_and_client" && threadId.startsWith("lead:")) {
                    const leadId = threadId.slice("lead:".length);
                    setLeads((prev) => prev.filter((l) => l.id !== leadId));
                    setDeliverables((prev) =>
                      prev.filter(
                        (d) => !(d.targetType === "lead" && d.targetId === leadId)
                      )
                    );
                    clearLocalCacheKeys([`admin_leads_${queryLimit}`]);
                  }
                  await handleRefresh();
                }}
              />
            </SectionErrorBoundary>
          )}

          {activeTab === "feedback" && (
            <SectionErrorBoundary sectionName="Feedback & Platform Settings">
              <AdminFeedbackAndSettings
                feedback={feedback}
                projects={projects}
                settings={settings}
                onRefresh={handleRefresh}
              />
            </SectionErrorBoundary>
          )}

          {activeTab === "design" && (
            <SectionErrorBoundary sectionName="AI Design Studio">
              <AdminDesignStudio />
            </SectionErrorBoundary>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#11131A]/60 px-4 py-3 text-xs text-gray-400">
            <span>Showing up to {queryLimit} records per section.</span>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => setQueryLimit((prev) => prev + 15)}
            >
              Load More Records (+15)
            </Button>
          </div>
        </>
      )}
    </DashboardShell>
  );
}

export default function AdminPage() {
  return (
    <RoleGuard allowedRoles={ADMIN_ALLOWED_ROLES}>
      <Suspense
        fallback={
          <div className="min-h-[100dvh] bg-[#0B0C10] flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          </div>
        }
      >
        <AdminDashboardContent />
      </Suspense>
    </RoleGuard>
  );
}
