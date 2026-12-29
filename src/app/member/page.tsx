"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Inbox,
  Layers,
  MessageSquare,
  Package,
  Paperclip,
  PlusCircle,
  Radio,
  RefreshCw,
  Save,
  Send,
  Shield,
  ShieldCheck,
  UploadCloud,
  X,
} from "lucide-react";
import { collection, limit, query, where } from "firebase/firestore";
import { RoleGuard } from "@/components/RoleGuard";
import { DashboardShell, type DashboardTabItem } from "@/components/DashboardShell";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { DashboardCardsSkeleton } from "@/components/Skeletons";
import { Button, buttonClasses } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import type { ThreadSummaryItem } from "@/components/messaging/ProjectMessagingHub";

const TabFallback = () => <DashboardCardsSkeleton cards={3} />;

const MemberCatalogCreator = dynamic(
  () => import("@/components/member/MemberCatalogCreator").then((m) => m.MemberCatalogCreator),
  { loading: TabFallback }
);
const ProjectMessagingHub = dynamic(
  () => import("@/components/messaging/ProjectMessagingHub").then((m) => m.ProjectMessagingHub),
  { loading: TabFallback }
);
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import { isApprovedPublishedItem } from "@/lib/catalog-approval";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  clearLocalCacheKeys,
  fetchQueryCachedFirst,
  normalizeDeliverable,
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
  DeliverableArtifact,
  DeliverableSubmission,
  LeadItem,
  LeadStatus,
  ProductItem,
  ProjectItem,
  ProjectStatus,
  ServiceItem,
  UserRole,
} from "@/types/domain";

const MEMBER_ALLOWED_ROLES: UserRole[] = ["member", "admin"];

interface OutputDraft {
  summary: string;
  liveUrl: string;
  artifacts: DeliverableArtifact[];
}

const DELIVERABLE_STATUS_STYLE: Record<string, string> = {
  pending_verification: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  verified: "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  sent_to_client: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  revision_requested: "border-rose-500/40 bg-rose-500/15 text-rose-200",
};

function MemberAreaContent() {
  const { user, firebaseUser } = useAuth();
  const { queueFiles, discardPreview, commitUploads } = usePendingUploads();
  const [activeTab, setActiveTab] = useState("leads");
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [queryLimit, setQueryLimit] = useState(15);
  const [loading, setLoading] = useState(true);
  const [catalogLoaded, setCatalogLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [deliverables, setDeliverables] = useState<DeliverableSubmission[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [noteMedia, setNoteMedia] = useState<
    Record<string, { url: string; type: "image" | "video" }>
  >({});
  const [leadNoteDrafts, setLeadNoteDrafts] = useState<Record<string, string>>({});
  const [outputDrafts, setOutputDrafts] = useState<Record<string, OutputDraft>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState("");
  const [actionError, setActionError] = useState("");
  const [rulesFallbackNotice, setRulesFallbackNotice] = useState(false);
  const rulesFallbackRef = useRef(false);
  const userEmail = user?.email || "";
  const userRole = user?.role || "member";
  const firebaseUid = firebaseUser?.uid || "";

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
      // Ignore secondary deliverable fallback errors
    }
  }, [queryLimit]);

  const loadFallbackFromApi = useCallback(async () => {
    try {
      setActionError("");
      // Keep full project payload (including progressNotes) for member updates/history
      const [projRes, leadsRes, delivRes] = await Promise.all([
        authFetch(`/api/projects?all=true&limit=${queryLimit}`),
        authFetch(`/api/leads?limit=${queryLimit}`),
        authFetch(`/api/deliverables?limit=${queryLimit}`),
      ]);
      const [projData, leadsData, delivData] = await Promise.all([
        projRes.json().catch(() => ({})),
        leadsRes.json().catch(() => ({})),
        delivRes.json().catch(() => ({})),
      ]);
      if (!projRes.ok || !leadsRes.ok) {
        throw new Error(
          projData?.error || leadsData?.error || "Failed to load assigned workspace."
        );
      }
      setProjects((projData.projects || []).map(normalizeProject));
      setLeads((leadsData.leads || []).map(normalizeLead));
      if (delivRes.ok) {
        setDeliverables(
          (delivData.deliverables || []).map(normalizeDeliverable)
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to load member workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [queryLimit]);

  const loadCatalog = useCallback(async (forceServer = false) => {
    const loadViaApi = async () => {
      try {
        const [svcRes, prodRes] = await Promise.all([
          authFetch("/api/services?all=true&limit=50"),
          authFetch("/api/products?all=true&limit=50"),
        ]);
        const [svcData, prodData] = await Promise.all([
          svcRes.json().catch(() => ({})),
          prodRes.json().catch(() => ({})),
        ]);
        if (svcRes.ok) {
          setServices(sortServices((svcData.services || []).map(normalizeService)));
        }
        if (prodRes.ok) {
          setProducts(sortProducts((prodData.products || []).map(normalizeProduct)));
        }
        setCatalogLoaded(true);
      } catch {
        // Ignore secondary catalog fetch failure
      }
    };

    const db = getFirebaseDb();
    if (!db || rulesFallbackRef.current) {
      await loadViaApi();
      return;
    }
    try {
      const [svcItems, prodItems] = await Promise.all([
        fetchQueryCachedFirst<ServiceItem>(
          query(collection(db, "services"), limit(50)),
          "member_services",
          { forceServer, maxAgeMs: 180_000 }
        ),
        fetchQueryCachedFirst<ProductItem>(
          query(collection(db, "products"), limit(50)),
          "member_products",
          { forceServer, maxAgeMs: 180_000 }
        ),
      ]);
      setServices(sortServices(svcItems.map(normalizeService)));
      setProducts(sortProducts(prodItems.map(normalizeProduct)));
      setCatalogLoaded(true);
    } catch (err) {
      const fbErr = err as { code?: string };
      if (fbErr?.code === "permission-denied") {
        rulesFallbackRef.current = true;
        setRulesFallbackNotice(true);
        await loadViaApi();
      }
    }
  }, []);

  useEffect(() => {
    if (!userEmail) {
      setLoading(false);
      return;
    }

    const cachedLeads = readLocalCache<LeadItem[]>(
      `member_leads_${userEmail}_${queryLimit}`,
      120_000
    );
    const cachedProjects = readLocalCache<ProjectItem[]>(
      `member_projects_${userEmail}_${queryLimit}`,
      120_000
    );
    if (cachedLeads) setLeads(cachedLeads);
    if (cachedProjects) setProjects(cachedProjects);
    if (cachedLeads || cachedProjects) setLoading(false);

    const db = getFirebaseDb();
    if (!db || !firebaseUid || rulesFallbackNotice) {
      void loadFallbackFromApi();
      return;
    }

    let cancelled = false;
    let fallbackTriggered = false;
    const settled = new Set<string>();
    const watchdogTimer = window.setTimeout(() => {
      if (!cancelled && !fallbackTriggered && settled.size < 2) {
        fallbackTriggered = true;
        void loadFallbackFromApi();
      }
    }, 8000);

    const markReady = (key: string) => {
      settled.add(key);
      if (settled.size >= 2 && !cancelled) {
        setLoading(false);
      }
    };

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

    const projectsQuery =
      userRole === "admin"
        ? query(collection(db, "projects"), limit(queryLimit))
        : query(
            collection(db, "projects"),
            where("assignedMemberEmails", "array-contains", userEmail),
            limit(queryLimit)
          );

    const unsubProjects = subscribeQueryDeduped<ProjectItem>(
      `member:projects:${userEmail}:${userRole}:${queryLimit}`,
      projectsQuery,
      (items) => {
        if (!cancelled) {
          const sorted = sortByCreatedDesc(items.map(normalizeProject));
          setProjects(sorted);
          writeLocalCache(`member_projects_${userEmail}_${queryLimit}`, sorted);
          markReady("projects");
        }
      },
      handleListenerError
    );

    const leadsQuery =
      userRole === "admin"
        ? query(collection(db, "leads"), limit(queryLimit))
        : query(
            collection(db, "leads"),
            where("assignedMemberEmails", "array-contains", userEmail),
            limit(queryLimit)
          );

    const unsubLeads = subscribeQueryDeduped<LeadItem>(
      `member:leads:${userEmail}:${userRole}:${queryLimit}`,
      leadsQuery,
      (items) => {
        if (!cancelled) {
          const sorted = sortByCreatedDesc(items.map(normalizeLead));
          setLeads(sorted);
          writeLocalCache(`member_leads_${userEmail}_${queryLimit}`, sorted);
          markReady("leads");
        }
      },
      handleListenerError
    );

    const deliverablesQuery =
      userRole === "admin"
        ? query(collection(db, "deliverables"), limit(queryLimit))
        : query(
            collection(db, "deliverables"),
            where("assignedMemberEmails", "array-contains", userEmail),
            limit(queryLimit)
          );

    const unsubDeliverables = subscribeQueryDeduped<DeliverableSubmission>(
      `member:deliverables:${userEmail}:${userRole}:${queryLimit}`,
      deliverablesQuery,
      (items) => {
        if (!cancelled) {
          setDeliverables(sortByCreatedDesc(items.map(normalizeDeliverable)));
        }
      },
      () => {
        if (!cancelled) void loadDeliverablesFromApi();
      }
    );

    return () => {
      cancelled = true;
      window.clearTimeout(watchdogTimer);
      unsubProjects();
      unsubLeads();
      unsubDeliverables();
    };
  }, [
    userEmail,
    userRole,
    firebaseUid,
    queryLimit,
    rulesFallbackNotice,
    loadFallbackFromApi,
    loadDeliverablesFromApi,
  ]);

  // Lazy-fetch Studio Catalog only when opening the catalog or submission tab
  useEffect(() => {
    if (
      (activeTab === "catalog" || activeTab === "submit_catalog") &&
      userEmail &&
      firebaseUid &&
      !catalogLoaded
    ) {
      void loadCatalog(false);
    }
  }, [activeTab, userEmail, firebaseUid, catalogLoaded, loadCatalog]);

  async function handleRefreshMemberData() {
    if (!userEmail) return;
    setRefreshing(true);
    setActionError("");
    try {
      clearLocalCacheKeys([
        `member_leads_${userEmail}_${queryLimit}`,
        `member_projects_${userEmail}_${queryLimit}`,
        "member_services",
        "member_products",
      ]);
      await Promise.all([
        activeTab === "catalog" || activeTab === "submit_catalog" || catalogLoaded
          ? loadCatalog(true)
          : Promise.resolve(),
        loadDeliverablesFromApi(),
        rulesFallbackRef.current ? loadFallbackFromApi() : Promise.resolve(),
      ]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to refresh workspace."
      );
    } finally {
      setRefreshing(false);
    }
  }

  const assignedProjects = useMemo(() => {
    if (!userEmail) return [];
    if (userRole === "admin") return projects;
    const currentEmail = userEmail.trim().toLowerCase();
    return projects.filter((p) =>
      (p.assignedMemberEmails || [])
        .map((e) => e.trim().toLowerCase())
        .includes(currentEmail)
    );
  }, [projects, userEmail, userRole]);

  function getOutputDraft(key: string): OutputDraft {
    return (
      outputDrafts[key] || {
        summary: "",
        liveUrl: "",
        artifacts: [],
      }
    );
  }

  function updateOutputDraft(
    key: string,
    updater: Partial<OutputDraft> | ((prev: OutputDraft) => Partial<OutputDraft>)
  ) {
    setOutputDrafts((prev) => {
      const base = prev[key] || { summary: "", liveUrl: "", artifacts: [] };
      const patch = typeof updater === "function" ? updater(base) : updater;
      return {
        ...prev,
        [key]: { ...base, ...patch },
      };
    });
  }

  async function submitOutputForVerification(
    targetType: "lead" | "project",
    targetId: string
  ) {
    const key = `${targetType}:${targetId}`;
    const draft = getOutputDraft(key);
    if (!draft.summary.trim()) {
      setActionError("Please describe the completed output before submitting.");
      return;
    }

    setSavingId(`submit-${key}`);
    setActionError("");
    setSavedBanner("");

    let uploadSession: Awaited<ReturnType<typeof commitUploads>> | null = null;
    try {
      uploadSession = await commitUploads(draft.artifacts.map((a) => a.url));
      const resolvedArtifacts: DeliverableArtifact[] = draft.artifacts.map((art) => {
        const url = uploadSession ? uploadSession.resolveUrl(art.url) : art.url;
        const pid = (uploadSession ? uploadSession.getPublicId(art.url) : undefined) ?? art.publicId;
        return {
          ...art,
          url,
          ...(pid ? { publicId: pid } : {}),
        };
      });

      const res = await authFetch("/api/deliverables", {
        method: "POST",
        body: JSON.stringify({
          targetType,
          targetId,
          summary: draft.summary.trim(),
          liveUrl: draft.liveUrl.trim(),
          artifactUrls: resolvedArtifacts,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit output for verification.");
      }

      uploadSession.commitCleanup();
      setOutputDrafts((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setSavedBanner(
        "Output submitted! Routed to Admin for verification before client delivery."
      );
      if (rulesFallbackNotice) await loadFallbackFromApi();
    } catch (err) {
      if (uploadSession) {
        await uploadSession.rollback();
      }
      setActionError(
        err instanceof Error ? err.message : "Failed to submit deliverable."
      );
    } finally {
      setSavingId(null);
    }
  }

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
    setActionError("");
    setSavedBanner("");
    let uploadSession: Awaited<ReturnType<typeof commitUploads>> | null = null;
    try {
      const nextPayload: Record<string, unknown> = { ...payload };
      if (payload.noteMediaUrl) {
        uploadSession = await commitUploads([payload.noteMediaUrl]);
        nextPayload.noteMediaUrl = uploadSession.resolveUrl(payload.noteMediaUrl);
        const mediaPid = uploadSession.getPublicId(payload.noteMediaUrl);
        if (mediaPid) {
          nextPayload.noteMediaPublicId = mediaPid;
        }
      }

      const res = await authFetch(`/api/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(nextPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update project.");
      }
      uploadSession?.commitCleanup();
      if (payload.newProgressNote) {
        setNoteDrafts((prev) => ({ ...prev, [projectId]: "" }));
        setNoteMedia((prev) => {
          const copy = { ...prev };
          delete copy[projectId];
          return copy;
        });
      }
      setSavedBanner(
        payload.newProgressNote
          ? "Milestone update saved to Firestore."
          : "Project status saved to Firestore."
      );
      if (rulesFallbackNotice) await loadFallbackFromApi();
    } catch (err) {
      if (uploadSession) {
        await uploadSession.rollback();
      }
      setActionError(
        err instanceof Error ? err.message : "Failed to save project update."
      );
    } finally {
      setSavingId(null);
    }
  }

  async function updateAssignedLead(
    leadId: string,
    payload: { status?: LeadStatus; internalNotes?: string }
  ) {
    setSavingId(leadId);
    setActionError("");
    setSavedBanner("");
    try {
      const res = await authFetch(`/api/leads/${leadId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update client brief.");
      }
      if (payload.internalNotes !== undefined) {
        setLeadNoteDrafts((prev) => {
          const copy = { ...prev };
          delete copy[leadId];
          return copy;
        });
      }
      setSavedBanner(
        payload.internalNotes !== undefined
          ? "Task notes saved to Firestore."
          : "Task status updated in Firestore."
      );
      if (rulesFallbackNotice) await loadFallbackFromApi();
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to save task update."
      );
    } finally {
      setSavingId(null);
    }
  }

  const messageThreads = useMemo<ThreadSummaryItem[]>(() => {
    const leadThreads: ThreadSummaryItem[] = leads.map((l) => ({
      threadId: `lead:${l.id}`,
      targetType: "lead",
      targetId: l.id,
      title:
        l.referenceProjectTitle ||
        l.serviceTitles?.join(", ") ||
        `${l.clientName} Request`,
      subtitle: `Client Request · ${l.clientName}`,
      clientEmail: l.clientEmail,
      status: l.status,
    }));
    const projThreads: ThreadSummaryItem[] = assignedProjects.map((p) => ({
      threadId: `project:${p.id}`,
      targetType: "project",
      targetId: p.id,
      title: p.title,
      subtitle: `${p.category} Project`,
      clientEmail: "",
      status: p.status,
    }));
    return [...leadThreads, ...projThreads];
  }, [leads, assignedProjects]);

  const myPendingCatalogCount = useMemo(() => {
    const email = userEmail.trim().toLowerCase();
    const isMyPending = (raw: {
      approvalStatus?: string;
      createdBy?: string;
      submittedByEmail?: string;
    }) =>
      raw.approvalStatus === "pending" &&
      ((raw.submittedByEmail || "").toLowerCase() === email ||
        (raw.createdBy || "").toLowerCase() === email);
    return (
      services.filter(isMyPending).length +
      products.filter(isMyPending).length +
      projects.filter(isMyPending).length
    );
  }, [services, products, projects, userEmail]);

  const tabs: DashboardTabItem[] = [
    {
      id: "leads",
      label: "Assigned Tasks",
      icon: <Inbox className="w-4 h-4" />,
      badge: leads.length,
    },
    {
      id: "projects",
      label: "Assigned Projects",
      icon: <FolderKanban className="w-4 h-4" />,
      badge: assignedProjects.length,
    },
    {
      id: "submit_catalog",
      label: "Add Service / Product",
      icon: <PlusCircle className="w-4 h-4" />,
      badge: myPendingCatalogCount,
    },
    {
      id: "submissions",
      label: "Verification Status",
      icon: <ShieldCheck className="w-4 h-4" />,
      badge: deliverables.length,
    },
    {
      id: "messages",
      label: "Project Chat",
      icon: <MessageSquare className="w-4 h-4" />,
      badge: messageThreads.length,
    },
    {
      id: "catalog",
      label: "Studio Catalog",
      icon: <Layers className="w-4 h-4" />,
    },
  ];

  function renderOutputSubmitter(targetType: "lead" | "project", targetId: string) {
    const key = `${targetType}:${targetId}`;
    const draft = getOutputDraft(key);
    const isSubmitting = savingId === `submit-${key}`;

    return (
      <div className="rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-white flex items-center gap-1.5">
            <UploadCloud className="w-4 h-4 text-violet-400" aria-hidden="true" />
            Submit Final Output for Admin Verification
          </p>
          <span className="text-[10px] font-mono text-gray-400">
            Admin reviews &rarr; Verify &rarr; Send to Client Box
          </span>
        </div>

        <textarea
          rows={2}
          value={draft.summary}
          onChange={(e) => updateOutputDraft(key, { summary: e.target.value })}
          placeholder="Describe delivered work, setup steps, or final notes for Admin review..."
          className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={draft.liveUrl}
            onChange={(e) => updateOutputDraft(key, { liveUrl: e.target.value })}
            placeholder="Live deployment / deliverable link (optional)..."
            className="flex-1 min-w-[180px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
          />
          <CloudinaryUploadButton
            folder="deliverables"
            accept="image/*,video/*,.pdf,.zip,.txt"
            multiple
            label="Select File / Video"
            onQueueFiles={queueFiles}
            onQueued={(items) =>
              updateOutputDraft(key, (prevDraft) => ({
                artifacts: [
                  ...prevDraft.artifacts,
                  ...items.map((item) => ({
                    url: item.previewUrl,
                    label: item.fileName || "Deliverable Asset",
                    type: (item.resourceType === "video"
                      ? "video"
                      : item.resourceType === "raw"
                        ? "file"
                        : "image") as "video" | "file" | "image",
                  })),
                ],
              }))
            }
          />
          <Button
            variant="primary"
            size="sm"
            loading={isSubmitting}
            disabled={!draft.summary.trim()}
            onClick={() => submitOutputForVerification(targetType, targetId)}
          >
            {!isSubmitting && <Send className="w-3.5 h-3.5" aria-hidden="true" />}
            Submit for Verification
          </Button>
        </div>

        {draft.artifacts.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {draft.artifacts.map((art, i) => (
              <span
                key={`${art.url}-${i}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-200"
              >
                <Paperclip className="w-3 h-3" aria-hidden="true" />
                {art.label || `Attachment ${i + 1}`}
                <button
                  type="button"
                  aria-label="Remove attachment"
                  onClick={() => {
                    discardPreview(art.url);
                    updateOutputDraft(key, (prevDraft) => ({
                      artifacts: prevDraft.artifacts.filter((_, idx) => idx !== i),
                    }));
                  }}
                  className="text-gray-300 hover:text-white cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <DashboardShell
      title="Member Workspace"
      subtitle="Execute assigned tasks, submit outputs for Admin verification & chat with team"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      headerActions={
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            variant="primary"
            size="sm"
            onClick={() => setActiveTab("submit_catalog")}
          >
            <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Add Submission</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleRefreshMemberData}
            loading={refreshing}
            aria-label="Refresh workspace"
          >
            {!refreshing && <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <span className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] font-mono text-emerald-300">
            <Radio className="w-3 h-3 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            Live Sync
          </span>
        </div>
      }
    >
      {user?.role === "admin" && (
        <div className="mb-5 rounded-2xl border border-violet-500/35 bg-violet-600/10 p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-violet-100">
            <Shield className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-white">
                Admin View of Member Workspace
              </p>
              <p className="text-gray-300 mt-0.5">
                Assign members inside <strong>Admin Panel &rarr; Hire Us Leads</strong>{" "}
                or <strong>Portfolio Projects</strong>, and verify submitted outputs in{" "}
                <strong>Verification</strong>.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5 shrink-0">
            <Link
              href="/admin?tab=leads"
              className={buttonClasses({ variant: "primary", size: "xs" })}
            >
              Assign Tasks &rarr;
            </Link>
            <Link
              href="/admin?tab=verification"
              className={buttonClasses({ variant: "outline", size: "xs" })}
            >
              Verify Outputs &rarr;
            </Link>
          </div>
        </div>
      )}

      {rulesFallbackNotice && (
        <div className="mb-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          Using standard sync mode. Click Refresh anytime to view the latest updates.
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          aria-live="assertive"
          className="mb-5 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="xs"
              loading={refreshing}
              onClick={() => void handleRefreshMemberData()}
            >
              <RefreshCw className="w-3 h-3" aria-hidden="true" />
              Retry
            </Button>
            <button
              type="button"
              onClick={() => setActionError("")}
              className="text-gray-300 hover:text-white cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {savedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="mb-5 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {savedBanner}
          </span>
          <button
            type="button"
            onClick={() => setSavedBanner("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {loading ? (
        <DashboardCardsSkeleton cards={4} />
      ) : (
        <>
          {/* 1. ASSIGNED CLIENT TASKS / BRIEFS */}
          {activeTab === "leads" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Assigned Tasks &amp; Client Requests
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Work on tasks routed to you by Admin, submit deliverables for Admin
                  verification, and chat directly with the client &amp; team.
                </p>
              </div>

              {leads.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-8 sm:p-10 text-center space-y-2">
                  <Inbox className="w-8 h-8 text-violet-400 mx-auto" aria-hidden="true" />
                  <p className="text-sm font-medium text-white">
                    No Tasks Assigned Yet
                  </p>
                  <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
                    When an Admin assigns <span className="text-violet-300">{user?.email}</span>{" "}
                    to a client request in Hire Us Leads, it appears here in real time.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {leads.map((lead) => {
                    const currentNote =
                      leadNoteDrafts[lead.id] !== undefined
                        ? leadNoteDrafts[lead.id]
                        : lead.internalNotes || "";

                    return (
                      <div
                        key={lead.id}
                        className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <h3 className="font-display text-base sm:text-lg font-bold text-white">
                                {lead.referenceProjectTitle ||
                                  lead.serviceTitles?.join(", ") ||
                                  lead.clientName}
                              </h3>
                              <span className="rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-200">
                                {lead.clientName}
                              </span>
                            </div>
                            <p className="text-xs text-violet-300 break-all mt-0.5">
                              {lead.clientEmail}
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setActiveThreadId(`lead:${lead.id}`);
                                setActiveTab("messages");
                              }}
                            >
                              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                              Chat
                            </Button>
                            <select
                              value={lead.status}
                              disabled={savingId === lead.id}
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
                        </div>

                        <p className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-3.5 sm:p-4 text-xs sm:text-sm text-gray-200 whitespace-pre-wrap">
                          {lead.requirements}
                        </p>

                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            aria-label={`Team notes for ${lead.clientName}`}
                            value={currentNote}
                            onChange={(e) =>
                              setLeadNoteDrafts((prev) => ({
                                ...prev,
                                [lead.id]: e.target.value,
                              }))
                            }
                            placeholder="Internal note for team & admin..."
                            className="flex-1 rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                          />
                          <Button
                            variant="secondary"
                            size="sm"
                            loading={savingId === lead.id}
                            onClick={() =>
                              updateAssignedLead(lead.id, {
                                internalNotes: currentNote,
                              })
                            }
                          >
                            {savingId !== lead.id && (
                              <Save className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            Save Note
                          </Button>
                        </div>

                        {renderOutputSubmitter("lead", lead.id)}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 2. ASSIGNED PORTFOLIO PROJECTS */}
          {activeTab === "projects" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  My Assigned Projects
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Update build status, post WIP milestone notes, and submit final
                  outputs for Admin verification.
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
                    portfolio project, it appears here automatically.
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

                          <div className="flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => {
                                setActiveThreadId(`project:${proj.id}`);
                                setActiveTab("messages");
                              }}
                            >
                              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                              Chat
                            </Button>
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
                                label="Select WIP Photo/Video"
                                onQueueFiles={queueFiles}
                                onQueued={(items) => {
                                  const first = items[0];
                                  if (!first) return;
                                  setNoteMedia((prev) => {
                                    const old = prev[proj.id];
                                    if (old?.url?.startsWith("blob:")) {
                                      discardPreview(old.url);
                                    }
                                    return {
                                      ...prev,
                                      [proj.id]: {
                                        url: first.previewUrl,
                                        type:
                                          first.resourceType === "video"
                                            ? "video"
                                            : "image",
                                      },
                                    };
                                  });
                                }}
                              />
                              {uploaded && (
                                <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  Staged locally (uploads on Post)
                                  <button
                                    type="button"
                                    aria-label="Remove attached media"
                                    onClick={() => {
                                      discardPreview(uploaded.url);
                                      setNoteMedia((prev) => {
                                        const copy = { ...prev };
                                        delete copy[proj.id];
                                        return copy;
                                      });
                                    }}
                                    className="text-gray-400 hover:text-white cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                </span>
                              )}
                            </div>
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={savingId === proj.id}
                              disabled={!draft.trim()}
                              onClick={() =>
                                updateProjectProgress(proj.id, {
                                  newProgressNote: draft,
                                  noteMediaUrl: uploaded?.url,
                                  noteMediaType: uploaded?.type,
                                })
                              }
                            >
                              {savingId !== proj.id && (
                                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              Post Milestone
                            </Button>
                          </div>
                        </div>

                        {renderOutputSubmitter("project", proj.id)}

                        {proj.progressNotes?.length > 0 && (
                          <div className="space-y-2 pt-2">
                            <p className="text-xs font-mono uppercase tracking-wider text-gray-400">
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
                                  isImageMediaUrl(note.mediaUrl, note.mediaType) ? (
                                    <div className="overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-sm">
                                      <AutoResizeImage
                                        src={note.mediaUrl}
                                        alt={`Progress note from ${note.authorName}`}
                                        caption={note.note}
                                        fitMode="fluid"
                                        containerClassName="w-full"
                                        imgClassName="max-h-52"
                                        expandButtonPosition="top-right"
                                      />
                                    </div>
                                  ) : (
                                    <a
                                      href={note.mediaUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-block text-violet-300 hover:underline"
                                    >
                                      View attached {note.mediaType || "media"} &rarr;
                                    </a>
                                  )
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

          {/* 3. MEMBER SUBMITTED OUTPUTS & ADMIN VERIFICATION STATUS */}
          {activeTab === "submissions" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Submitted Outputs &amp; Admin Verification
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Track every deliverable you submitted for Admin review, verification,
                  and final delivery to the Client Message Box.
                </p>
              </div>

              {deliverables.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-10 text-center text-sm text-gray-400">
                  No deliverables submitted yet. Use &ldquo;Submit Final Output&rdquo; inside
                  any assigned task or project.
                </div>
              ) : (
                <div className="space-y-3">
                  {deliverables.map((del) => (
                    <div
                      key={del.id}
                      className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="font-display text-base font-bold text-white">
                            {del.targetTitle}
                          </h3>
                          <p className="text-[11px] text-gray-400">
                            Submitted {new Date(del.createdAt).toLocaleString()}
                            {del.clientEmail ? ` · Client: ${del.clientEmail}` : ""}
                          </p>
                        </div>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                            DELIVERABLE_STATUS_STYLE[del.status] ||
                            "border-white/15 text-gray-300"
                          }`}
                        >
                          {del.status.replaceAll("_", " ")}
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-gray-200 whitespace-pre-wrap">
                        {del.summary}
                      </p>

                      {del.adminReviewNote && (
                        <div className="rounded-xl border border-violet-500/30 bg-violet-600/10 px-3 py-2 text-xs text-violet-100">
                          <strong>Admin Note:</strong> {del.adminReviewNote}
                        </div>
                      )}

                      {(del.liveUrl || del.artifactUrls.length > 0) && (
                        <div className="flex flex-wrap gap-2">
                          {del.liveUrl && (
                            <a
                              href={del.liveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-violet-300 hover:underline"
                            >
                              Live Link
                              <ExternalLink className="w-3 h-3" aria-hidden="true" />
                            </a>
                          )}
                          {del.artifactUrls.map((art, i) => (
                            <a
                              key={`${art.url}-${i}`}
                              href={art.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                            >
                              <Paperclip className="w-3 h-3" aria-hidden="true" />
                              {art.label || `File ${i + 1}`}
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. MEMBER CATALOG SUBMISSIONS (SERVICES, PRODUCTS & PROJECTS) */}
          {activeTab === "submit_catalog" && (
            <SectionErrorBoundary sectionName="Catalog Submission Form">
              <MemberCatalogCreator
                userEmail={user?.email || ""}
                services={services}
                products={products}
                projects={projects}
                onSubmitted={async () => {
                  clearLocalCacheKeys([
                    "member_services",
                    "member_products",
                    `member_projects_${userEmail}_${queryLimit}`,
                  ]);
                  await Promise.all([
                    loadCatalog(true),
                    rulesFallbackRef.current ? loadFallbackFromApi() : Promise.resolve(),
                  ]);
                }}
              />
            </SectionErrorBoundary>
          )}

          {/* 4. REAL-TIME PROJECT CHAT */}
          {activeTab === "messages" && (
            <SectionErrorBoundary sectionName="Team & Client Chat">
              <ProjectMessagingHub
                currentUserEmail={user?.email || ""}
                currentUserRole={user?.role === "admin" ? "admin" : "member"}
                threads={messageThreads}
                initialThreadId={activeThreadId}
                rulesFallback={rulesFallbackNotice}
                title="Team & Client Project Chat"
                subtitle="Real-time messaging strictly scoped to your assigned tasks and projects."
              />
            </SectionErrorBoundary>
          )}

          {/* 5. STUDIO CATALOG */}
          {activeTab === "catalog" && (
            <div className="space-y-6">
              <div>
                <h2 className="font-display text-2xl font-bold text-white">
                  Active Studio Services, Products &amp; Showcases
                </h2>
                <p className="text-xs sm:text-sm text-gray-400">
                  Live approved services, products, and portfolio projects.
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {services
                  .filter(isApprovedPublishedItem)
                  .map((svc) => (
                    <div
                      key={svc.id}
                      className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 space-y-2"
                    >
                      <span className="text-[11px] font-mono text-violet-300">
                        Service · {svc.category}
                      </span>
                      <h3 className="font-display text-base font-bold text-white">
                        {svc.title}
                      </h3>
                      <p className="text-xs text-gray-400">{svc.tagline}</p>
                    </div>
                  ))}
                {products
                  .filter(isApprovedPublishedItem)
                  .map((prod) => (
                    <div
                      key={prod.id}
                      className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 space-y-2"
                    >
                      <span className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300">
                        <Package className="w-3.5 h-3.5" aria-hidden="true" />
                        Product · {prod.category}
                      </span>
                      <h3 className="font-display text-base font-bold text-white">
                        {prod.name}
                      </h3>
                      <p className="text-xs text-gray-400">{prod.tagline}</p>
                    </div>
                  ))}
              </div>
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-[#11131A]/60 px-4 py-3 text-xs text-gray-400">
            <span>Bounded query limit: {queryLimit} tasks per feed.</span>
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
    </DashboardShell>
  );
}

export default function MemberPage() {
  return (
    <RoleGuard allowedRoles={MEMBER_ALLOWED_ROLES}>
      <MemberAreaContent />
    </RoleGuard>
  );
}
