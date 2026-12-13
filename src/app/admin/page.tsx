"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Database,
  FolderKanban,
  Inbox,
  Layers,
  LayoutDashboard,
  Loader2,
  Megaphone,
  MessageSquareQuote,
  Package,
  Radio,
  Share2,
  Shield,
  Sparkles,
} from "lucide-react";
import { collection, query } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { AdminServicesManager } from "@/components/admin/AdminServicesManager";
import { AdminProductsManager } from "@/components/admin/AdminProductsManager";
import { AdminPortfolioManager } from "@/components/admin/AdminPortfolioManager";
import { AdminBroadcastManager } from "@/components/admin/AdminBroadcastManager";
import { AdminRolesManager } from "@/components/admin/AdminRolesManager";
import { AdminLeadsManager } from "@/components/admin/AdminLeadsManager";
import { AdminSocialManager } from "@/components/admin/AdminSocialManager";
import { AdminFeedbackAndSettings } from "@/components/admin/AdminFeedbackAndSettings";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  normalizeFeedback,
  normalizeLead,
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
  AppUser,
  BroadcastItem,
  FeedbackItem,
  LeadItem,
  ProductItem,
  ProjectItem,
  RoleAssignment,
  ServiceItem,
  SiteSettings,
} from "@/types/domain";

function AdminDashboardContent() {
  const { user, firebaseUser } = useAuth();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "overview";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [preselectedNotifyServiceId, setPreselectedNotifyServiceId] = useState<
    string | null
  >(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [broadcasts, setBroadcasts] = useState<BroadcastItem[]>([]);
  const [broadcastsFallbackApi, setBroadcastsFallbackApi] = useState(false);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [error, setError] = useState("");
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);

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

  const loadFallbackFromApi = useCallback(async () => {
    try {
      const [svcRes, prodRes, projRes, leadsRes, fbRes, rolesRes, setRes, notifyRes] =
        await Promise.all([
          authFetch("/api/services?all=true"),
          authFetch("/api/products?all=true"),
          authFetch("/api/projects?all=true"),
          authFetch("/api/leads"),
          authFetch("/api/feedback?scope=all"),
          authFetch("/api/admin/roles"),
          authFetch("/api/admin/settings"),
          authFetch("/api/admin/notify"),
        ]);

      const [
        svcData,
        prodData,
        projData,
        leadsData,
        fbData,
        rolesData,
        setData,
        notifyData,
      ] = await Promise.all([
        svcRes.json(),
        prodRes.json(),
        projRes.json(),
        leadsRes.json(),
        fbRes.json(),
        rolesRes.json(),
        setRes.json(),
        notifyRes.json(),
      ]);

      setServices(svcData.services || []);
      setProducts(prodData.products || []);
      setProjects(projData.projects || []);
      setLeads(leadsData.leads || []);
      setFeedback(fbData.feedback || []);
      setAssignments(rolesData.assignments || []);
      setUsers(rolesData.users || []);
      setBroadcasts(notifyData.broadcasts || []);
      if (setData.settings) setSettings(setData.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!user || !firebaseUser) return;
    const db = getFirebaseDb();
    if (!db) {
      void loadFallbackFromApi();
      return;
    }

    let cancelled = false;
    let fallbackTriggered = false;
    const settled = new Set<string>();

    const markReady = (key: string) => {
      settled.add(key);
      if (settled.size >= 8 && !cancelled) {
        setLoading(false);
      }
    };

    const handleListenerError = (err: { code?: string; message?: string }) => {
      if (cancelled) return;
      if (err?.code === "permission-denied" && !fallbackTriggered) {
        fallbackTriggered = true;
        setRulesFallbackNotice(true);
        void loadFallbackFromApi();
        return;
      }
      setLoading(false);
    };

    const unsubServices = subscribeQuery<ServiceItem>(
      query(collection(db, "services")),
      (items) => {
        if (!cancelled) {
          setServices(sortServices(items.map(normalizeService)));
          markReady("services");
        }
      },
      handleListenerError
    );

    const unsubProjects = subscribeQuery<ProjectItem>(
      query(collection(db, "projects")),
      (items) => {
        if (!cancelled) {
          setProjects(sortByCreatedDesc(items.map(normalizeProject)));
          markReady("projects");
        }
      },
      handleListenerError
    );

    const unsubProducts = subscribeQuery<ProductItem>(
      query(collection(db, "products")),
      (items) => {
        if (!cancelled) {
          setProducts(sortProducts(items.map(normalizeProduct)));
          markReady("products");
        }
      },
      handleListenerError
    );

    const unsubLeads = subscribeQuery<LeadItem>(
      query(collection(db, "leads")),
      (items) => {
        if (!cancelled) {
          setLeads(sortByCreatedDesc(items.map(normalizeLead)));
          markReady("leads");
        }
      },
      handleListenerError
    );

    const unsubFeedback = subscribeQuery<FeedbackItem>(
      query(collection(db, "feedback")),
      (items) => {
        if (!cancelled) {
          setFeedback(sortByCreatedDesc(items.map(normalizeFeedback)));
          markReady("feedback");
        }
      },
      handleListenerError
    );

    const unsubRoles = subscribeQuery<RoleAssignment & { id?: string }>(
      query(collection(db, "role_assignments")),
      (items) => {
        if (!cancelled) {
          const normalized = items
            .map((item) => ({
              ...item,
              email: (item.email || item.id || "").toLowerCase(),
            }))
            .sort((a, b) =>
              String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""))
            );
          setAssignments(normalized);
          markReady("roles");
        }
      },
      handleListenerError
    );

    const unsubUsers = subscribeQuery<AppUser & { id?: string }>(
      query(collection(db, "users")),
      (items) => {
        if (!cancelled) {
          const normalized = items
            .map((item) => ({
              ...item,
              uid: item.uid || item.id || "",
            }))
            .sort((a, b) =>
              String(b.lastLoginAt || "").localeCompare(String(a.lastLoginAt || ""))
            );
          setUsers(normalized);
          markReady("users");
        }
      },
      handleListenerError
    );

    const unsubSettings = subscribeDoc<Partial<SiteSettings>>(
      "site_settings",
      "main",
      (data) => {
        if (!cancelled) {
          setSettings(normalizeSiteSettings(data));
          markReady("settings");
        }
      },
      handleListenerError
    );

    const unsubBroadcasts = subscribeQuery<BroadcastItem>(
      query(collection(db, "broadcasts")),
      (items) => {
        if (!cancelled) {
          setBroadcasts(sortByCreatedDesc(items));
        }
      },
      () => {
        if (!cancelled) {
          setBroadcastsFallbackApi(true);
          void loadBroadcastsFromApi();
        }
      }
    );

    return () => {
      cancelled = true;
      unsubServices();
      unsubProducts();
      unsubProjects();
      unsubLeads();
      unsubFeedback();
      unsubRoles();
      unsubUsers();
      unsubSettings();
      unsubBroadcasts();
    };
  }, [user, firebaseUser, loadFallbackFromApi, loadBroadcastsFromApi]);

  const handleRefresh = useCallback(async () => {
    if (rulesFallbackNotice) {
      await loadFallbackFromApi();
    } else if (broadcastsFallbackApi) {
      await loadBroadcastsFromApi();
    }
  }, [
    rulesFallbackNotice,
    broadcastsFallbackApi,
    loadFallbackFromApi,
    loadBroadcastsFromApi,
  ]);

  async function handleSeedStarter() {
    setSeeding(true);
    try {
      const res = await authFetch("/api/admin/seed", { method: "POST" });
      if (res.ok && rulesFallbackNotice) {
        await loadFallbackFromApi();
      }
    } finally {
      setSeeding(false);
    }
  }

  const members = assignments.filter((a) => a.role === "member" && a.active !== false);
  const activeClientCount = users.filter(
    (u) => (!u.role || u.role === "client") && u.email
  ).length;
  const pendingFeedbackCount = feedback.filter((f) => f.status === "pending").length;
  const newLeadsCount = leads.filter((l) => l.status === "new").length;
  const activeSocialCount = (settings.socialLinks || []).filter(
    (s) => s.active !== false && s.url
  ).length;

  const tabs: DashboardTabItem[] = [
    {
      id: "overview",
      label: "Overview",
      icon: <LayoutDashboard className="w-4 h-4" />,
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
      id: "roles",
      label: "Admin & Member Lists",
      icon: <Shield className="w-4 h-4" />,
    },
    {
      id: "leads",
      label: "Hire Us Leads",
      icon: <Inbox className="w-4 h-4" />,
      badge: newLeadsCount,
    },
    {
      id: "feedback",
      label: "Feedback & Site",
      icon: <MessageSquareQuote className="w-4 h-4" />,
      badge: pendingFeedbackCount,
    },
  ];

  return (
    <DashboardShell
      title="Admin Control Center"
      subtitle="Live Firestore sync: services, portfolio, RBAC lists, leads & moderation"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        <span className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-mono text-emerald-300">
          <Radio className="w-3 h-3 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
          Live Sync
        </span>
      }
    >
      {rulesFallbackNotice && (
        <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Direct Firestore <code className="text-white">onSnapshot</code> listeners
          received <code className="text-white">permission-denied</code>. Deploy{" "}
          <code className="text-white">firestore.rules</code> in Firebase Console to
          enable direct client real-time updates (using Admin API sync meanwhile).
        </div>
      )}

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-gray-400">
          <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          <p className="text-sm">Connecting real-time Firestore listeners...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          {error}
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
                      Your Firestore Catalog is Empty
                    </div>
                    <p className="text-xs text-gray-300">
                      Create services from scratch, or write our editable starter
                      services (IoT, Web Development, Video Editing, Room Decoration)
                      into Firestore in one click.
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
                    Seed Starter Data into Firestore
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
                    <p className="text-xs text-gray-500">No client inquiries yet.</p>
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
                      className="text-xs text-violet-300 hover:text-violet-200"
                    >
                      Manage RBAC →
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
            />
          )}

          {activeTab === "products" && (
            <AdminProductsManager
              products={products}
              onRefresh={handleRefresh}
            />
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

          {activeTab === "roles" && (
            <AdminRolesManager
              assignments={assignments}
              users={users}
              onRefresh={handleRefresh}
            />
          )}

          {activeTab === "leads" && (
            <AdminLeadsManager
              leads={leads}
              members={members}
              onRefresh={handleRefresh}
            />
          )}

          {activeTab === "feedback" && (
            <AdminFeedbackAndSettings
              feedback={feedback}
              projects={projects}
              settings={settings}
              onRefresh={handleRefresh}
            />
          )}
        </>
      )}
    </DashboardShell>
  );
}

export default function AdminPage() {
  return (
    <RoleGuard allowedRoles={["admin"]}>
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0B0C10] flex items-center justify-center">
            <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          </div>
        }
      >
        <AdminDashboardContent />
      </Suspense>
    </RoleGuard>
  );
}
