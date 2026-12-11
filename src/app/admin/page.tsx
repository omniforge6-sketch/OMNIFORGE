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
  MessageSquareQuote,
  Shield,
  Sparkles,
} from "lucide-react";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { AdminServicesManager } from "@/components/admin/AdminServicesManager";
import { AdminPortfolioManager } from "@/components/admin/AdminPortfolioManager";
import { AdminRolesManager } from "@/components/admin/AdminRolesManager";
import { AdminLeadsManager } from "@/components/admin/AdminLeadsManager";
import { AdminFeedbackAndSettings } from "@/components/admin/AdminFeedbackAndSettings";
import { authFetch } from "@/lib/api-client";
import { DEFAULT_SITE_SETTINGS } from "@/lib/constants";
import type {
  AppUser,
  FeedbackItem,
  LeadItem,
  ProjectItem,
  RoleAssignment,
  ServiceItem,
  SiteSettings,
} from "@/types/domain";

function AdminDashboardContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") || "overview";

  const [activeTab, setActiveTab] = useState(initialTab);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [assignments, setAssignments] = useState<RoleAssignment[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [error, setError] = useState("");

  const loadAllAdminData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [svcRes, projRes, leadsRes, fbRes, rolesRes, setRes] =
        await Promise.all([
          authFetch("/api/services?all=true"),
          authFetch("/api/projects?all=true"),
          authFetch("/api/leads"),
          authFetch("/api/feedback?scope=all"),
          authFetch("/api/admin/roles"),
          authFetch("/api/admin/settings"),
        ]);

      const [svcData, projData, leadsData, fbData, rolesData, setData] =
        await Promise.all([
          svcRes.json(),
          projRes.json(),
          leadsRes.json(),
          fbRes.json(),
          rolesRes.json(),
          setRes.json(),
        ]);

      setServices(svcData.services || []);
      setProjects(projData.projects || []);
      setLeads(leadsData.leads || []);
      setFeedback(fbData.feedback || []);
      setAssignments(rolesData.assignments || []);
      setUsers(rolesData.users || []);
      if (setData.settings) setSettings(setData.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load admin data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAllAdminData();
  }, [loadAllAdminData]);

  async function handleSeedStarter() {
    setSeeding(true);
    try {
      const res = await authFetch("/api/admin/seed", { method: "POST" });
      if (res.ok) await loadAllAdminData();
    } finally {
      setSeeding(false);
    }
  }

  const members = assignments.filter((a) => a.role === "member" && a.active !== false);
  const pendingFeedbackCount = feedback.filter((f) => f.status === "pending").length;
  const newLeadsCount = leads.filter((l) => l.status === "new").length;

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
      subtitle="Manage services, portfolio media, RBAC email lists, leads & moderation"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-gray-400">
          <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          <p className="text-sm">Loading Firestore collections...</p>
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-sm text-rose-300">
          {error}
        </div>
      ) : (
        <>
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Live Services",
                    value: services.length,
                    tab: "services",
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
                  {
                    label: "Privileged Emails",
                    value: assignments.length,
                    tab: "roles",
                  },
                ].map((kpi) => (
                  <button
                    key={kpi.label}
                    type="button"
                    onClick={() => setActiveTab(kpi.tab)}
                    className="rounded-2xl border border-white/[0.08] bg-[#11131A] hover:border-violet-500/50 p-5 text-left transition cursor-pointer"
                  >
                    <p className="text-xs text-gray-400">{kpi.label}</p>
                    <p className="mt-2 font-display text-3xl font-bold text-white">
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

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6 space-y-4">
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

                <div className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6 space-y-4">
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
            </div>
          )}

          {activeTab === "services" && (
            <AdminServicesManager
              services={services}
              onRefresh={loadAllAdminData}
            />
          )}

          {activeTab === "portfolio" && (
            <AdminPortfolioManager
              projects={projects}
              services={services}
              feedback={feedback}
              members={members}
              onRefresh={loadAllAdminData}
            />
          )}

          {activeTab === "roles" && (
            <AdminRolesManager
              assignments={assignments}
              users={users}
              onRefresh={loadAllAdminData}
            />
          )}

          {activeTab === "leads" && (
            <AdminLeadsManager
              leads={leads}
              members={members}
              onRefresh={loadAllAdminData}
            />
          )}

          {activeTab === "feedback" && (
            <AdminFeedbackAndSettings
              feedback={feedback}
              projects={projects}
              settings={settings}
              onRefresh={loadAllAdminData}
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
