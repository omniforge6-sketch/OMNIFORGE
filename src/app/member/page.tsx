"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  FolderKanban,
  Inbox,
  Layers,
  Loader2,
  Radio,
  Send,
} from "lucide-react";
import { collection, query, where } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  normalizeLead,
  normalizeProject,
  normalizeService,
  sortByCreatedDesc,
  sortServices,
  subscribeQuery,
} from "@/lib/firebase/realtime";
import type {
  LeadItem,
  LeadStatus,
  ProjectItem,
  ProjectStatus,
  ServiceItem,
} from "@/types/domain";

function MemberAreaContent() {
  const { user, firebaseUser } = useAuth();
  const [activeTab, setActiveTab] = useState("projects");
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [noteMedia, setNoteMedia] = useState<
    Record<string, { url: string; type: "image" | "video" }>
  >({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);

  const loadFallbackFromApi = useCallback(async () => {
    try {
      const [projRes, leadsRes, svcRes] = await Promise.all([
        authFetch("/api/projects?all=true"),
        authFetch("/api/leads"),
        authFetch("/api/services?all=true"),
      ]);
      const [projData, leadsData, svcData] = await Promise.all([
        projRes.json(),
        leadsRes.json(),
        svcRes.json(),
      ]);
      setProjects(projData.projects || []);
      setLeads(leadsData.leads || []);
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
      if (settled.size >= 3 && !cancelled) {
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

    const leadsQuery =
      user.role === "admin"
        ? query(collection(db, "leads"))
        : query(
            collection(db, "leads"),
            where("assignedMemberEmails", "array-contains", user.email)
          );

    const unsubLeads = subscribeQuery<LeadItem>(
      leadsQuery,
      (items) => {
        if (!cancelled) {
          setLeads(sortByCreatedDesc(items.map(normalizeLead)));
          markReady("leads");
        }
      },
      handleListenerError
    );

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

    return () => {
      cancelled = true;
      unsubProjects();
      unsubLeads();
      unsubServices();
    };
  }, [user, firebaseUser, loadFallbackFromApi]);

  const assignedProjects = useMemo(() => {
    if (!user) return [];
    return projects.filter((p) =>
      (p.assignedMemberEmails || []).map((e) => e.toLowerCase()).includes(user.email)
    );
  }, [projects, user]);

  async function updateProjectProgress(
    projectId: string,
    payload: {
      status?: ProjectStatus;
      newProgressNote?: string;
      noteMediaUrl?: string;
      noteMediaType?: "image" | "video";
    }
  ) {
    setSavingId(projectId);
    try {
      const res = await authFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setNoteDrafts((prev) => ({ ...prev, [projectId]: "" }));
        setNoteMedia((prev) => {
          const copy = { ...prev };
          delete copy[projectId];
          return copy;
        });
        if (rulesFallbackNotice) await loadFallbackFromApi();
      }
    } finally {
      setSavingId(null);
    }
  }

  async function updateAssignedLead(
    leadId: string,
    payload: { status?: LeadStatus; internalNotes?: string }
  ) {
    setSavingId(leadId);
    try {
      const res = await authFetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (res.ok && rulesFallbackNotice) await loadFallbackFromApi();
    } finally {
      setSavingId(null);
    }
  }

  const tabs: DashboardTabItem[] = [
    {
      id: "projects",
      label: "Assigned Projects",
      icon: <FolderKanban className="w-4 h-4" />,
      badge: assignedProjects.length,
    },
    {
      id: "leads",
      label: "Assigned Briefs",
      icon: <Inbox className="w-4 h-4" />,
      badge: leads.length,
    },
    {
      id: "catalog",
      label: "Studio Catalog",
      icon: <Layers className="w-4 h-4" />,
    },
  ];

  return (
    <DashboardShell
      title="Member Workspace"
      subtitle="Live Firestore sync: assigned builds, milestone previews & client briefs"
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
          Deploy <code className="text-white">firestore.rules</code> in Firebase
          Console for direct <code className="text-white">onSnapshot</code> streaming
          (using API sync meanwhile).
        </div>
      )}

      {loading ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-gray-400">
          <Loader2 className="w-7 h-7 animate-spin text-violet-400" />
          <p className="text-sm">Connecting member workspace...</p>
        </div>
      ) : (
        <>
          {activeTab === "projects" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  My Assigned Projects
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Update build status and upload work-in-progress photos or videos to
                  Cloudinary for team visibility.
                </p>
              </div>

              {assignedProjects.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center space-y-2">
                  <FolderKanban className="w-8 h-8 text-cyan-400 mx-auto" />
                  <h3 className="font-display text-lg font-semibold text-white">
                    No Projects Assigned Yet
                  </h3>
                  <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                    When an Admin assigns{" "}
                    <span className="text-cyan-300">{user?.email}</span> to a
                    portfolio project, it appears here automatically in real time.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {assignedProjects.map((proj) => {
                    const draft = noteDrafts[proj.id] || "";
                    const uploaded = noteMedia[proj.id];

                    return (
                      <div
                        key={proj.id}
                        className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div>
                            <span className="rounded-full bg-cyan-500/15 border border-cyan-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                              {proj.category}
                            </span>
                            <h3 className="font-display text-xl font-bold text-white mt-2">
                              {proj.title}
                            </h3>
                            <p className="text-xs text-gray-400 mt-1">
                              {proj.summary}
                            </p>
                          </div>

                          <select
                            value={proj.status}
                            disabled={savingId === proj.id}
                            onChange={(e) =>
                              updateProjectProgress(proj.id, {
                                status: e.target.value as ProjectStatus,
                              })
                            }
                            className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
                          >
                            <option value="planning">Planning</option>
                            <option value="in_progress">In Progress</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>

                        <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
                          <p className="text-xs font-semibold text-gray-200">
                            Post Progress Milestone
                          </p>
                          <textarea
                            rows={2}
                            value={draft}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [proj.id]: e.target.value,
                              }))
                            }
                            placeholder="Share progress note, hardware test results, or preview link..."
                            className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                          />
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              <CloudinaryUploadButton
                                folder="updates"
                                label="Attach WIP Photo/Video"
                                onUploaded={(res) =>
                                  setNoteMedia((prev) => ({
                                    ...prev,
                                    [proj.id]: {
                                      url: res.url,
                                      type:
                                        res.resourceType === "video"
                                          ? "video"
                                          : "image",
                                    },
                                  }))
                                }
                              />
                              {uploaded && (
                                <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Media attached
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              disabled={savingId === proj.id || !draft.trim()}
                              onClick={() =>
                                updateProjectProgress(proj.id, {
                                  newProgressNote: draft,
                                  noteMediaUrl: uploaded?.url,
                                  noteMediaType: uploaded?.type,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Post Update
                            </button>
                          </div>
                        </div>

                        {proj.progressNotes?.length > 0 && (
                          <div className="space-y-2 pt-2">
                            <p className="text-xs font-mono uppercase tracking-wider text-gray-500">
                              Recent Updates
                            </p>
                            {proj.progressNotes.map((note) => (
                              <div
                                key={note.id}
                                className="rounded-xl border border-white/[0.06] bg-[#0B0C10]/60 p-3 text-xs space-y-2"
                              >
                                <div className="flex items-center justify-between text-gray-400">
                                  <span className="font-semibold text-gray-200">
                                    {note.authorName}
                                  </span>
                                  <span>
                                    {new Date(note.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <p className="text-gray-300">{note.note}</p>
                                {note.mediaUrl && (
                                  <a
                                    href={note.mediaUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-block text-violet-300 hover:underline"
                                  >
                                    View attached {note.mediaType || "media"} →
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === "leads" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Assigned Client Briefs
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Client requests assigned to you by an Admin.
                </p>
              </div>

              {leads.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center text-sm text-gray-400">
                  No client briefs assigned to {user?.email} yet.
                </div>
              ) : (
                <div className="space-y-4">
                  {leads.map((lead) => (
                    <div
                      key={lead.id}
                      className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-6 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="font-display text-lg font-bold text-white">
                            {lead.clientName}
                          </h3>
                          <p className="text-xs text-violet-300">
                            {lead.clientEmail} · {lead.serviceTitles?.join(", ")}
                          </p>
                        </div>
                        <select
                          value={lead.status}
                          onChange={(e) =>
                            updateAssignedLead(lead.id, {
                              status: e.target.value as LeadStatus,
                            })
                          }
                          className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white"
                        >
                          <option value="new">New</option>
                          <option value="reviewing">Reviewing</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                      <p className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 text-sm text-gray-200 whitespace-pre-wrap">
                        {lead.requirements}
                      </p>
                      {lead.internalNotes && (
                        <p className="text-xs text-gray-400">
                          Notes: {lead.internalNotes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === "catalog" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Active Studio Services & Showcases
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Live capabilities synced from Firestore.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {services.map((svc) => (
                  <div
                    key={svc.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 space-y-2"
                  >
                    <span className="text-[11px] font-mono text-violet-300">
                      {svc.category}
                    </span>
                    <h3 className="font-display text-base font-bold text-white">
                      {svc.title}
                    </h3>
                    <p className="text-xs text-gray-400">{svc.tagline}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </DashboardShell>
  );
}

export default function MemberPage() {
  return (
    <RoleGuard allowedRoles={["member", "admin"]}>
      <MemberAreaContent />
    </RoleGuard>
  );
}
