"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Inbox,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import {
  collection,
  limit,
  limitToLast,
  orderBy,
  query,
  where,
} from "firebase/firestore";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { ModalDialog } from "@/components/ModalDialog";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import { getFirebaseDb } from "@/lib/firebase/client";
import {
  clearLocalCacheKeys,
  normalizeProjectMessage,
  readLocalCache,
  sortByCreatedAsc,
  subscribeQueryDeduped,
  writeLocalCache,
} from "@/lib/firebase/realtime";
import type {
  DeliverableSubmission,
  ProjectMessageItem,
  UserRole,
} from "@/types/domain";

export interface ThreadSummaryItem {
  threadId: string;
  targetType: "lead" | "project";
  targetId: string;
  title: string;
  subtitle: string;
  clientEmail: string;
  status: string;
}

interface ProjectMessagingHubProps {
  currentUserEmail: string;
  currentUserRole: UserRole;
  threads: ThreadSummaryItem[];
  deliverables?: DeliverableSubmission[];
  initialThreadId?: string | null;
  rulesFallback?: boolean;
  title?: string;
  subtitle?: string;
  onThreadDeleted?: (
    threadId: string,
    mode: "messages_only" | "thread_and_client"
  ) => void | Promise<void>;
}

const ROLE_BADGE: Record<UserRole, string> = {
  admin: "border-violet-500/40 bg-violet-600/20 text-violet-200",
  member: "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  client: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
};

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/media/private?")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

function formatSafeTimestamp(raw?: string, timeOnly = false): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  return timeOnly
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString();
}

export function ProjectMessagingHub({
  currentUserEmail,
  currentUserRole,
  threads,
  deliverables = [],
  initialThreadId,
  rulesFallback = false,
  title = "Project Message Box & Real-Time Chat",
  subtitle = "Communicate directly with clients, team members, and admins per project.",
  onThreadDeleted,
}: ProjectMessagingHubProps) {
  const toast = useToast();
  const [selectedThreadId, setSelectedThreadId] = useState<string>(
    initialThreadId || threads[0]?.threadId || ""
  );
  const [deleteTargetThread, setDeleteTargetThread] =
    useState<ThreadSummaryItem | null>(null);
  const [deletingMode, setDeletingMode] = useState<
    "messages_only" | "thread_and_client" | null
  >(null);
  const [messages, setMessages] = useState<ProjectMessageItem[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [attachment, setAttachment] = useState<{
    url: string;
    type: "image" | "video" | "link" | "file";
  } | null>(null);
  const [sending, setSending] = useState(false);
  const { queueFiles, discardPreview, commitUploads } = usePendingUploads();
  const [error, setError] = useState("");
  const [apiFallback, setApiFallback] = useState(rulesFallback);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevThreadRef = useRef<string>("");
  const msgIdemKeyRef = useRef<string>("");

  useEffect(() => {
    if (rulesFallback) setApiFallback(true);
  }, [rulesFallback]);

  useEffect(() => {
    if (initialThreadId && threads.some((t) => t.threadId === initialThreadId)) {
      setSelectedThreadId(initialThreadId);
    }
  }, [initialThreadId, threads]);

  useEffect(() => {
    if (!selectedThreadId && threads[0]?.threadId) {
      setSelectedThreadId(threads[0].threadId);
    }
  }, [selectedThreadId, threads]);

  const activeThread = useMemo(
    () => threads.find((t) => t.threadId === selectedThreadId) || threads[0] || null,
    [threads, selectedThreadId]
  );

  // Reset unsent draft/attachment/errors when switching conversations
  useEffect(() => {
    setDraftText("");
    setAttachment(null);
    setError("");
    msgIdemKeyRef.current = "";
  }, [activeThread?.threadId]);

  const normalizedUserEmail = currentUserEmail.trim().toLowerCase() || "anon";

  const loadViaApi = useCallback(
    async (threadId: string, cacheKey?: string, isCancelled?: () => boolean) => {
      if (!threadId) return;
      try {
        const res = await authFetch(
          `/api/messages?threadId=${encodeURIComponent(threadId)}&limit=60`
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data?.error || "Unable to load messages.");
        }
        if (isCancelled?.()) return;
        if (Array.isArray(data.messages)) {
          const sorted = sortByCreatedAsc(
            (data.messages as ProjectMessageItem[]).map(normalizeProjectMessage)
          );
          setMessages(sorted);
          if (cacheKey) {
            writeLocalCache(cacheKey, sorted);
          }
        }
      } catch (err) {
        if (!isCancelled?.()) {
          setError(err instanceof Error ? err.message : "Unable to load messages.");
        }
      } finally {
        if (!isCancelled?.()) setLoadingMessages(false);
      }
    },
    []
  );

  useEffect(() => {
    const threadId = activeThread?.threadId;
    if (!threadId) {
      setMessages([]);
      setLoadingMessages(false);
      return;
    }

    const cacheKey = `msgs_${currentUserRole}_${normalizedUserEmail}_${threadId}`;
    const cached = readLocalCache<ProjectMessageItem[]>(cacheKey, 90_000);
    if (cached) {
      setMessages(cached);
      setLoadingMessages(false);
    } else {
      setMessages([]);
      setLoadingMessages(true);
    }

    const db = getFirebaseDb();
    if (!db) {
      setApiFallback(true);
      return;
    }

    if (apiFallback) {
      let cancelled = false;
      const runPoll = () => {
        if (
          typeof document !== "undefined" &&
          document.visibilityState === "hidden"
        ) {
          return;
        }
        void loadViaApi(threadId, cacheKey, () => cancelled);
      };
      runPoll();
      const timer = window.setInterval(runPoll, 6000);
      const handleVisibility = () => {
        if (document.visibilityState === "visible") {
          runPoll();
        }
      };
      document.addEventListener("visibilitychange", handleVisibility);
      return () => {
        cancelled = true;
        window.clearInterval(timer);
        document.removeEventListener("visibilitychange", handleVisibility);
      };
    }

    let cancelled = false;
    const normalizedEmail = normalizedUserEmail;

    // Query constraints aligned strictly with firestore.rules + firestore.indexes.json
    const streamQuery =
      currentUserRole === "admin"
        ? query(
            collection(db, "project_messages"),
            where("threadId", "==", threadId),
            orderBy("createdAt", "asc"),
            limitToLast(60)
          )
        : currentUserRole === "member"
          ? query(
              collection(db, "project_messages"),
              where("assignedMemberEmails", "array-contains", normalizedEmail),
              orderBy("createdAt", "desc"),
              limit(120)
            )
          : query(
              collection(db, "project_messages"),
              where("clientEmail", "==", normalizedEmail),
              where("kind", "in", ["chat", "verified_delivery"]),
              orderBy("createdAt", "desc"),
              limit(120)
            );

    const streamKey = `msgs:${currentUserRole}:${normalizedEmail}:${threadId}`;
    const unsub = subscribeQueryDeduped<ProjectMessageItem>(
      streamKey,
      streamQuery,
      (items) => {
        if (cancelled) return;
        const filtered =
          currentUserRole === "admin"
            ? items
            : items.filter(
                (m) =>
                  m.threadId === threadId &&
                  !(currentUserRole === "client" && m.kind === "system")
              );
        const sorted = sortByCreatedAsc(filtered.map(normalizeProjectMessage));
        setMessages(sorted);
        writeLocalCache(cacheKey, sorted);
        setLoadingMessages(false);
      },
      (err) => {
        if (cancelled) return;
        if (err?.code === "permission-denied" || err?.code === "failed-precondition") {
          setApiFallback(true);
          return;
        }
        setError("Real-time sync interrupted. Switching to API fallback.");
        setApiFallback(true);
      }
    );

    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeThread?.threadId, apiFallback, currentUserEmail, currentUserRole, loadViaApi]);

  // Keep scroll anchored cleanly on thread change or when near bottom
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !activeThread?.threadId) return;
    const isThreadSwitch = prevThreadRef.current !== activeThread.threadId;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (isThreadSwitch || nearBottom) {
      el.scrollTop = el.scrollHeight;
    }
    prevThreadRef.current = activeThread.threadId;
  }, [messages.length, activeThread?.threadId]);

  async function handleManualRefresh() {
    if (!activeThread?.threadId) return;
    setRefreshing(true);
    setError("");
    const cacheKey = `msgs_${currentUserRole}_${normalizedUserEmail}_${activeThread.threadId}`;
    await loadViaApi(activeThread.threadId, cacheKey);
    setRefreshing(false);
  }

  async function handleDeleteThread(
    thread: ThreadSummaryItem,
    mode: "messages_only" | "thread_and_client"
  ) {
    setDeletingMode(mode);
    setError("");
    try {
      const res = await authFetch(
        `/api/messages?threadId=${encodeURIComponent(thread.threadId)}&mode=${mode}`,
        { method: "DELETE" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Unable to delete chat.");
      }

      const cacheKey = `msgs_${currentUserRole}_${normalizedUserEmail}_${thread.threadId}`;
      clearLocalCacheKeys([cacheKey]);

      if (activeThread?.threadId === thread.threadId) {
        setMessages([]);
        if (mode === "thread_and_client") {
          setSelectedThreadId("");
        }
      }

      setDeleteTargetThread(null);
      toast.success(
        mode === "thread_and_client" ? "Chat window deleted" : "Chat history cleared",
        mode === "thread_and_client"
          ? `Removed "${thread.title}" and ${data.deletedMessages ?? 0} message(s).`
          : `Deleted ${data.deletedMessages ?? 0} message(s) in "${thread.title}".`
      );
      await onThreadDeleted?.(thread.threadId, mode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to delete chat.";
      setError(msg);
      toast.error("Delete failed", msg);
    } finally {
      setDeletingMode(null);
    }
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || (!draftText.trim() && !attachment)) return;
    setSending(true);
    setError("");

    let uploadSession: Awaited<ReturnType<typeof commitUploads>> | null = null;
    try {
      if (!msgIdemKeyRef.current) {
        msgIdemKeyRef.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `msg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      let resolvedAttachmentUrl = attachment?.url;
      let attachmentPublicId: string | undefined;
      if (attachment?.url) {
        uploadSession = await commitUploads([attachment.url]);
        resolvedAttachmentUrl = uploadSession.resolveUrl(attachment.url);
        attachmentPublicId = uploadSession.getPublicId(attachment.url);
      }

      const res = await authFetch("/api/messages", {
        method: "POST",
        headers: {
          "Idempotency-Key": msgIdemKeyRef.current,
        },
        body: JSON.stringify({
          targetType: activeThread.targetType,
          targetId: activeThread.targetId,
          text: draftText.trim(),
          ...(resolvedAttachmentUrl
            ? {
                attachmentUrl: resolvedAttachmentUrl,
                ...(attachmentPublicId ? { attachmentPublicId } : {}),
                attachmentType: attachment?.type,
              }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status < 500) {
          msgIdemKeyRef.current = "";
        }
        throw new Error(data.error || "Unable to send message.");
      }

      uploadSession?.commitCleanup();
      msgIdemKeyRef.current = "";
      setDraftText("");
      setAttachment(null);
      if (data.message && (apiFallback || !getFirebaseDb())) {
        const appended = normalizeProjectMessage(data.message);
        setMessages((prev) => {
          const next = sortByCreatedAsc([...prev, appended]);
          writeLocalCache(
            `msgs_${currentUserRole}_${normalizedUserEmail}_${activeThread.threadId}`,
            next
          );
          return next;
        });
      }
    } catch (err) {
      if (uploadSession) {
        await uploadSession.rollback();
      }
      setError(err instanceof Error ? err.message : "Failed to send message.");
    } finally {
      setSending(false);
    }
  }

  const deliveredToMe = useMemo(() => {
    if (currentUserRole !== "client") return [];
    const normalizedEmail = currentUserEmail.trim().toLowerCase();
    return deliverables.filter(
      (d) =>
        d.status === "sent_to_client" &&
        (d.clientEmail || "").trim().toLowerCase() === normalizedEmail
    );
  }, [deliverables, currentUserEmail, currentUserRole]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-violet-400" aria-hidden="true" />
          {title}
        </h2>
        <p className="text-xs sm:text-sm text-gray-400 mt-1">{subtitle}</p>
      </div>

      {/* Verified Deliverables Inbox Strip (shown prominently for Clients) */}
      {deliveredToMe.length > 0 && (
        <div className="rounded-2xl sm:rounded-3xl border border-emerald-500/35 bg-emerald-950/20 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            Verified Results Delivered by Admin ({deliveredToMe.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {deliveredToMe.map((del) => {
              const safeLiveUrl = safeExternalUrl(del.liveUrl);
              return (
                <div
                  key={del.id}
                  className="rounded-xl border border-emerald-500/25 bg-[#0B0C10] p-3.5 space-y-2 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {del.targetTitle}
                    </p>
                    <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 shrink-0">
                      Verified Delivery
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 whitespace-pre-wrap break-words">
                    {del.summary}
                  </p>
                  {del.adminReviewNote && (
                    <p className="text-[11px] text-emerald-200/90 bg-emerald-500/10 rounded-lg px-2.5 py-1.5 break-words">
                      Admin Note: {del.adminReviewNote}
                    </p>
                  )}
                  <div className="space-y-2 pt-1">
                    {safeLiveUrl && (
                      <a
                        href={safeLiveUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-300 hover:text-violet-200"
                      >
                        Open Live Result
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    )}
                    <div className="flex flex-wrap gap-2">
                      {del.artifactUrls.map((art, i) => {
                        const safeArt = safeExternalUrl(art.url);
                        if (!safeArt) return null;
                        if (isImageMediaUrl(safeArt, art.type)) {
                          return (
                            <div
                              key={`${safeArt}-${i}`}
                              className="w-full sm:w-56 overflow-hidden rounded-xl border border-white/10 bg-[#06070A]"
                            >
                              <AutoResizeImage
                                src={safeArt}
                                alt={art.label || `${del.targetTitle} deliverable ${i + 1}`}
                                caption={del.summary}
                                fitMode="fluid"
                                containerClassName="w-full"
                                imgClassName="max-h-44"
                                expandButtonPosition="top-right"
                              />
                            </div>
                          );
                        }
                        return (
                          <a
                            key={`${safeArt}-${i}`}
                            href={safeArt}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:text-cyan-200"
                          >
                            <Paperclip className="w-3 h-3" aria-hidden="true" />
                            {art.label || `Attachment ${i + 1}`}
                          </a>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {threads.length === 0 ? (
        <div className="rounded-2xl sm:rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-8 sm:p-10 text-center space-y-2">
          <Inbox className="w-8 h-8 text-violet-400 mx-auto" aria-hidden="true" />
          <h3 className="font-display text-base sm:text-lg font-semibold text-white">
            No Active Project Threads Yet
          </h3>
          <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
            Project message boxes unlock automatically once a client submits a request
            or an Admin assigns a task.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Thread Selector */}
          <div className="lg:col-span-4 rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-3 space-y-2 max-h-[240px] lg:max-h-[560px] overflow-y-auto">
            <p className="px-2 py-1 text-[11px] font-mono uppercase tracking-wider text-gray-400">
              Project Threads ({threads.length})
            </p>
            {threads.map((t) => {
              const isSelected = activeThread?.threadId === t.threadId;
              return (
                <div
                  key={t.threadId}
                  className={`flex items-stretch gap-1.5 rounded-xl border p-2.5 transition ${
                    isSelected
                      ? "border-violet-500/70 bg-violet-600/15"
                      : "border-white/[0.06] bg-[#0B0C10] hover:border-white/20"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedThreadId(t.threadId)}
                    className="flex-1 min-w-0 text-left cursor-pointer focus:outline-none"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-white truncate">
                        {t.title}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] capitalize text-violet-200 shrink-0">
                        {(t.status || "new").replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-400 truncate mt-1">
                      {t.subtitle}
                    </p>
                  </button>
                  {currentUserRole === "admin" && (
                    <button
                      type="button"
                      onClick={() => setDeleteTargetThread(t)}
                      aria-label={`Delete chat window ${t.title}`}
                      title="Delete chat window"
                      className="self-center p-1.5 rounded-lg border border-transparent text-gray-400 hover:text-rose-300 hover:border-rose-500/30 hover:bg-rose-500/10 transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Active Chat Panel */}
          <div className="lg:col-span-8 rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] flex flex-col min-h-[420px] max-h-[560px] overflow-hidden">
            {activeThread && (
              <>
                <div className="px-4 py-3 border-b border-white/[0.07] bg-[#0D0F15] flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white truncate">
                      {activeThread.title}
                    </p>
                    <p className="text-[11px] text-gray-400 truncate">
                      {activeThread.subtitle}
                      {activeThread.clientEmail ? ` · Client: ${activeThread.clientEmail}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="xs"
                      loading={refreshing}
                      onClick={handleManualRefresh}
                      aria-label="Refresh thread messages"
                    >
                      {!refreshing && <RefreshCw className="w-3 h-3" aria-hidden="true" />}
                      Refresh
                    </Button>
                    {currentUserRole === "admin" && (
                      <Button
                        variant="destructive"
                        size="xs"
                        onClick={() => setDeleteTargetThread(activeThread)}
                        aria-label={`Delete chat window ${activeThread.title}`}
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span className="hidden sm:inline">Delete Chat</span>
                      </Button>
                    )}
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-mono ${
                        apiFallback
                          ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                          : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      {apiFallback ? "API Polling" : "Real-time"}
                    </span>
                  </div>
                </div>

                <div
                  ref={scrollContainerRef}
                  className="flex-1 overflow-y-auto p-4 space-y-3"
                >
                  {loadingMessages ? (
                    <div className="py-12 text-center text-xs text-gray-400">
                      Loading conversation...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="py-12 text-center text-xs text-gray-400">
                      No messages in this project thread yet. Start the conversation below!
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMine =
                        (msg.senderEmail || "").trim().toLowerCase() ===
                        currentUserEmail.trim().toLowerCase();
                      const safeAttUrl = safeExternalUrl(msg.attachmentUrl);

                      if (msg.kind === "system") {
                        return (
                          <div
                            key={msg.id}
                            className="text-center text-[11px] text-gray-400 bg-white/[0.03] border border-white/[0.05] rounded-xl px-3 py-2 break-words"
                          >
                            {msg.text}{" "}
                            {msg.createdAt && (
                              <span className="text-gray-400">
                                · {formatSafeTimestamp(msg.createdAt)}
                              </span>
                            )}
                          </div>
                        );
                      }

                      if (msg.kind === "verified_delivery") {
                        return (
                          <div
                            key={msg.id}
                            className="rounded-2xl border border-emerald-500/40 bg-emerald-950/25 p-4 space-y-2 min-w-0"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
                                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                                Admin Verified &amp; Delivered Result
                              </span>
                              <span className="text-[10px] text-gray-400">
                                {formatSafeTimestamp(msg.createdAt)}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm text-gray-100 whitespace-pre-wrap break-words">
                              {msg.text}
                            </p>
                            {safeAttUrl && (
                              isImageMediaUrl(safeAttUrl, msg.attachmentType) ? (
                                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-sm">
                                  <AutoResizeImage
                                    src={safeAttUrl}
                                    alt={`${activeThread.title} verified attachment`}
                                    caption={msg.text}
                                    fitMode="fluid"
                                    containerClassName="w-full"
                                    imgClassName="max-h-60"
                                    expandButtonPosition="top-right"
                                  />
                                </div>
                              ) : (
                                <a
                                  href={safeAttUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 hover:underline"
                                >
                                  Open Verified Attachment
                                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                                </a>
                              )
                            )}
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}
                        >
                          <div
                            className={`max-w-[88%] sm:max-w-[78%] rounded-2xl border px-3.5 py-2.5 space-y-1.5 min-w-0 ${
                              isMine
                                ? "border-violet-500/50 bg-violet-600/20 text-white"
                                : "border-white/10 bg-[#0B0C10] text-gray-200"
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2 text-[10px]">
                              <span className="font-semibold text-white truncate max-w-[200px]">
                                {msg.senderName || msg.senderEmail}
                              </span>
                              <span
                                className={`rounded-full border px-1.5 py-0.5 uppercase font-mono ${
                                  ROLE_BADGE[msg.senderRole] || ROLE_BADGE.client
                                }`}
                              >
                                {msg.senderRole}
                              </span>
                              <span className="text-gray-400">
                                {formatSafeTimestamp(msg.createdAt, true)}
                              </span>
                            </div>
                            <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
                              {msg.text}
                            </p>
                            {safeAttUrl && (
                              isImageMediaUrl(safeAttUrl, msg.attachmentType) ? (
                                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-xs">
                                  <AutoResizeImage
                                    src={safeAttUrl}
                                    alt={`Attachment from ${msg.senderName || msg.senderEmail}`}
                                    caption={msg.text}
                                    fitMode="fluid"
                                    containerClassName="w-full"
                                    imgClassName="max-h-52"
                                    expandButtonPosition="top-right"
                                  />
                                </div>
                              ) : (
                                <a
                                  href={safeAttUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-cyan-300 hover:underline"
                                >
                                  <Paperclip className="w-3 h-3" aria-hidden="true" />
                                  View attached {msg.attachmentType || "file"}
                                </a>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSend}
                  className="p-3 sm:p-4 border-t border-white/[0.07] bg-[#0D0F15] space-y-2.5"
                >
                  {error && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300"
                    >
                      {error}
                    </div>
                  )}

                  {attachment && (
                    <div className="inline-flex items-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-xs text-cyan-200">
                      {attachment.type === "image" && (
                        <img
                          src={attachment.url}
                          alt="Staged attachment preview"
                          className="w-6 h-6 rounded object-cover border border-white/10"
                        />
                      )}
                      <Paperclip className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Attachment staged ({attachment.type} · uploads on Send)
                      </span>
                      <button
                        type="button"
                        aria-label="Remove attachment"
                        onClick={() => {
                          discardPreview(attachment.url);
                          setAttachment(null);
                        }}
                        className="text-gray-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <CloudinaryUploadButton
                      folder="messages"
                      accept="image/*,video/*,.pdf,.zip,.txt"
                      label="Attach"
                      onQueueFiles={queueFiles}
                      onQueued={(items) => {
                        const first = items[0];
                        if (!first) return;
                        if (attachment?.url?.startsWith("blob:")) {
                          discardPreview(attachment.url);
                        }
                        setAttachment({
                          url: first.previewUrl,
                          type:
                            first.resourceType === "video"
                              ? "video"
                              : first.resourceType === "raw"
                                ? "file"
                                : "image",
                        });
                      }}
                    />
                    <input
                      type="text"
                      aria-label="Message text"
                      value={draftText}
                      onChange={(e) => setDraftText(e.target.value)}
                      placeholder="Write a message on this project..."
                      className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-xs sm:text-sm text-white focus:border-violet-500 focus:outline-none"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      size="sm"
                      loading={sending}
                      disabled={!draftText.trim() && !attachment}
                    >
                      {!sending && <Send className="w-3.5 h-3.5" aria-hidden="true" />}
                      Send
                    </Button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}

      {/* Admin Delete Chat / Client Thread Confirmation Modal */}
      <ModalDialog
        open={Boolean(deleteTargetThread)}
        onClose={() => {
          if (!deletingMode) setDeleteTargetThread(null);
        }}
        titleId="delete-chat-modal-title"
        closeLabel="Close delete chat dialog"
        maxWidthClass="max-w-md"
      >
        {deleteTargetThread && (
          <div className="space-y-4">
            <div className="pr-8">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/35 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-300">
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                Delete Chat Window
              </div>
              <h3
                id="delete-chat-modal-title"
                className="mt-2 font-display text-lg font-bold text-white break-words"
              >
                {deleteTargetThread.title}
              </h3>
              <p className="mt-1 text-xs text-gray-400 break-words">
                {deleteTargetThread.subtitle}
                {deleteTargetThread.clientEmail
                  ? ` · ${deleteTargetThread.clientEmail}`
                  : ""}
              </p>
            </div>

            {deleteTargetThread.targetType === "lead" ? (
              <p className="text-xs text-gray-300 leading-relaxed">
                Choose whether to clear only the chat messages, or delete the{" "}
                <strong className="text-white">complete chat window and client request</strong>{" "}
                (including linked deliverables). The user&apos;s login account stays intact.
              </p>
            ) : (
              <p className="text-xs text-gray-300 leading-relaxed">
                This will permanently clear all chat messages for this portfolio project
                thread while keeping the live portfolio project intact.
              </p>
            )}

            <div className="flex flex-col gap-2 pt-1">
              {deleteTargetThread.targetType === "lead" && (
                <Button
                  variant="destructive"
                  size="md"
                  loading={deletingMode === "thread_and_client"}
                  disabled={Boolean(deletingMode)}
                  onClick={() =>
                    void handleDeleteThread(deleteTargetThread, "thread_and_client")
                  }
                  className="w-full"
                >
                  {deletingMode !== "thread_and_client" && (
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  )}
                  Delete Complete Chat &amp; Client Request
                </Button>
              )}

              <Button
                variant="secondary"
                size="md"
                loading={deletingMode === "messages_only"}
                disabled={Boolean(deletingMode)}
                onClick={() =>
                  void handleDeleteThread(deleteTargetThread, "messages_only")
                }
                className="w-full"
              >
                Clear Chat Messages Only
              </Button>

              <Button
                variant="ghost"
                size="sm"
                disabled={Boolean(deletingMode)}
                onClick={() => setDeleteTargetThread(null)}
                className="w-full"
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
