"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  FolderKanban,
  Inbox,
  Loader2,
  MessageSquarePlus,
  Plus,
  Radio,
  Settings,
  Star,
  Trash2,
} from "lucide-react";
import { collection, query, where } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { HireUsModal } from "@/components/HireUsModal";
import { FeedbackModal } from "@/components/FeedbackModal";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  normalizeFeedback,
  normalizeLead,
  normalizeProject,
  normalizeService,
  sortByCreatedDesc,
  sortServices,
  subscribeQuery,
} from "@/lib/firebase/realtime";
import type {
  FeedbackItem,
  LeadItem,
  ProjectItem,
  ServiceItem,
} from "@/types/domain";

function ClientPortalContent() {
  const { user, firebaseUser, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState("inquiries");
  const [loading, setLoading] = useState(true);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [myFeedback, setMyFeedback] = useState<FeedbackItem[]>([]);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [hireModalOpen, setHireModalOpen] = useState(false);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(
    undefined
  );
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);

  const loadFallbackFromApi = useCallback(async () => {
    try {
      const [leadsRes, fbRes, projRes, svcRes] = await Promise.all([
        authFetch("/api/leads"),
        authFetch("/api/feedback?scope=mine"),
        authFetch("/api/projects"),
        authFetch("/api/services"),
      ]);
      const [leadsData, fbData, projData, svcData] = await Promise.all([
        leadsRes.json(),
        fbRes.json(),
        projRes.json(),
        svcRes.json(),
      ]);
      setLeads(leadsData.leads || []);
      setMyFeedback(fbData.feedback || []);
      setProjects(projData.projects || []);
      setServices(svcData.services || []);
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
      if (settled.size >= 4 && !cancelled) {
        setLoading(false);
      }
    };

    const handleListenerError = (err: { code?: string }) => {
      if (cancelled) return;
      if (err?.code === "permission-denied" && !fallbackTriggered) {
        fallbackTriggered = true;
        setRulesFallbackNotice(true);
        void loadFallbackFromApi();
        return;
      }
      setLoading(false);
    };

    const unsubLeads = subscribeQuery<LeadItem>(
      query(collection(db, "leads"), where("clientEmail", "==", user.email)),
      (items) => {
        if (!cancelled) {
          setLeads(sortByCreatedDesc(items.map(normalizeLead)));
          markReady("leads");
        }
      },
      handleListenerError
    );

    const unsubFeedback = subscribeQuery<FeedbackItem>(
      query(collection(db, "feedback"), where("clientEmail", "==", user.email)),
      (items) => {
        if (!cancelled) {
          setMyFeedback(sortByCreatedDesc(items.map(normalizeFeedback)));
          markReady("feedback");
        }
      },
      handleListenerError
    );

    const unsubProjects = subscribeQuery<ProjectItem>(
      query(collection(db, "projects"), where("published", "==", true)),
      (items) => {
        if (!cancelled) {
          setProjects(sortByCreatedDesc(items.map(normalizeProject)));
          markReady("projects");
        }
      },
      handleListenerError
    );

    const unsubServices = subscribeQuery<ServiceItem>(
      query(collection(db, "services"), where("published", "==", true)),
      (items) => {
        if (!cancelled) {
          setServices(sortServices(items.map(normalizeService)));
          markReady("services");
        }
      },
      handleListenerError
    );

    return () => {
      cancelled = true;
      unsubLeads();
      unsubFeedback();
      unsubProjects();
      unsubServices();
    };
  }, [user, firebaseUser, loadFallbackFromApi]);

  async function deleteMyFeedback(id: string) {
    if (!confirm("Delete your submitted review?")) return;
    const res = await authFetch(`/api/feedback/${id}`, { method: "DELETE" });
    if (res.ok && rulesFallbackNotice) await loadFallbackFromApi();
  }

  const tabs: DashboardTabItem[] = [
    {
      id: "inquiries",
      label: "Track Services",
      icon: <Inbox className="w-4 h-4" />,
      badge: leads.length,
    },
    {
      id: "reviews",
      label: "My Reviews",
      icon: <Star className="w-4 h-4" />,
      badge: myFeedback.length,
    },
    {
      id: "showcase",
      label: "Browse Projects",
      icon: <FolderKanban className="w-4 h-4" />,
    },
    {
      id: "settings",
      label: "Account & Settings",
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  return (
    <DashboardShell
      title="Client Settings & Service Tracker"
      subtitle="Track booked services, manage your account & post project reviews"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        <div className="flex items-center gap-2">
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-mono text-emerald-300">
            <Radio className="w-3 h-3 animate-pulse" />
            Live Sync
          </span>
          <button
            type="button"
            onClick={() => setHireModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Brief
          </button>
        </div>
      }
    >
      {rulesFallbackNotice && (
        <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Deploy <code className="text-white">firestore.rules</code> in Firebase
          Console for direct <code className="text-white">onSnapshot</code> streaming
          (using API sync meanwhile).
        </div>
      )}

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-gray-400">
          <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          <p className="text-sm">Connecting your portal...</p>
        </div>
      ) : (
        <>
          {activeTab === "inquiries" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    My Project Requests
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400 break-words">
                    Requests submitted under{" "}
                    <span className="text-violet-300 break-all">{user?.email}</span> update
                    automatically in real time.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHireModalOpen(true)}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Request New Project
                </button>
              </div>

              {leads.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center space-y-3">
                  <Inbox className="w-8 h-8 text-violet-400 mx-auto" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    No Project Briefs Yet
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                    Have an IoT product, website, video edit, or room transformation in
                    mind? Click &ldquo;Request New Project&rdquo; to get started.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {leads.map((lead) => (
                    <div
                      key={lead.id}
                      className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap gap-2">
                          {lead.serviceTitles?.map((title) => (
                            <span
                              key={title}
                              className="rounded-full bg-violet-600/20 border border-violet-500/40 px-3 py-1 text-xs font-medium text-violet-200"
                            >
                              {title}
                            </span>
                          ))}
                        </div>
                        <span className="rounded-full border border-white/15 bg-white/[0.04] px-3 py-1 text-xs font-semibold capitalize text-emerald-300">
                          Status: {lead.status.replace("_", " ")}
                        </span>
                      </div>

                      <p className="text-sm text-gray-200 whitespace-pre-wrap">
                        {lead.requirements}
                      </p>

                      <div className="flex flex-wrap gap-4 pt-2 border-t border-white/[0.06] text-xs text-gray-400">
                        <span>Budget: {lead.budget || "Flexible"}</span>
                        <span>Timeline: {lead.timeline || "Standard"}</span>
                        <span>
                          Submitted: {new Date(lead.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "reviews" && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
                    My Feedback & Moderation Status
                  </h2>
                  <p className="text-xs sm:text-sm text-gray-400">
                    Reviews update automatically as soon as an Admin moderates them.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedProjectId(undefined);
                    setFeedbackModalOpen(true);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                >
                  <MessageSquarePlus className="w-4 h-4" />
                  Write a Review
                </button>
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
                        <button
                          type="button"
                          onClick={() => deleteMyFeedback(fb.id)}
                          aria-label={`Delete review for ${fb.projectTitle}`}
                          title="Delete review"
                          className="p-1.5 rounded-lg border border-white/10 hover:border-rose-500/40 text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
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

          {activeTab === "showcase" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Studio Projects
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Leave verified feedback on any completed build.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {projects.map((proj) => (
                  <div
                    key={proj.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <span className="text-[11px] font-mono text-violet-300">
                        {proj.category}
                      </span>
                      <h3 className="font-display text-base font-bold text-white mt-1">
                        {proj.title}
                      </h3>
                      <p className="text-xs text-gray-400 mt-1">{proj.summary}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        setFeedbackModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:text-violet-200 self-start cursor-pointer"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      Leave Review on This Project
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === "settings" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Account & Settings
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Manage your signed-in client session and jump back to studio
                  services anytime.
                </p>
              </div>

              <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Signed-in Name
                    </p>
                    <p className="text-sm font-semibold text-white mt-1 truncate">
                      {user?.displayName || "Client"}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 min-w-0">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Email Address
                    </p>
                    <p className="text-sm font-semibold text-violet-300 mt-1 break-all">
                      {user?.email}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Account Role
                    </p>
                    <p className="text-sm font-semibold text-emerald-300 uppercase mt-1">
                      {user?.role}
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4">
                    <p className="text-[11px] uppercase tracking-wider text-gray-500">
                      Tracked Service Briefs
                    </p>
                    <p className="text-sm font-semibold text-white mt-1">
                      {leads.length} Active / Submitted
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
                  <Link
                    href="/#services"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition"
                  >
                    Explore Home Services
                    <ArrowUpRight className="w-4 h-4" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => signOut()}
                    className="px-4 py-2.5 rounded-xl border border-white/15 hover:border-rose-500/40 text-xs font-medium text-gray-300 hover:text-rose-200 transition cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      <HireUsModal
        open={hireModalOpen}
        onClose={() => {
          setHireModalOpen(false);
          if (rulesFallbackNotice) void loadFallbackFromApi();
        }}
        services={services}
      />

      <FeedbackModal
        open={feedbackModalOpen}
        onClose={() => setFeedbackModalOpen(false)}
        projects={projects}
        preselectedProjectId={selectedProjectId}
        onSubmitted={() => {
          if (rulesFallbackNotice) void loadFallbackFromApi();
        }}
      />
    </DashboardShell>
  );
}

export default function ClientPage() {
  return (
    <RoleGuard allowedRoles={["client", "member", "admin"]}>
      <ClientPortalContent />
    </RoleGuard>
  );
}
