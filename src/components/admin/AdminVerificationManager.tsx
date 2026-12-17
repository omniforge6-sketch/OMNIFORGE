"use client";

import { useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  MessageSquare,
  Paperclip,
  RotateCcw,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { authFetch } from "@/lib/api-client";
import { isImageMediaUrl } from "@/lib/image-resize";
import type { DeliverableStatus, DeliverableSubmission } from "@/types/domain";

interface AdminVerificationManagerProps {
  deliverables: DeliverableSubmission[];
  onRefresh: () => Promise<void>;
  onOpenThread?: (threadId: string) => void;
}

const STATUS_FILTERS: Array<{ id: "all" | DeliverableStatus; label: string }> = [
  { id: "pending_verification", label: "Pending Verification" },
  { id: "verified", label: "Verified · Ready to Send" },
  { id: "sent_to_client", label: "Delivered to Client" },
  { id: "revision_requested", label: "Revision Requested" },
  { id: "all", label: "All Outputs" },
];

const STATUS_BADGE: Record<DeliverableStatus, string> = {
  pending_verification:
    "border-amber-500/40 bg-amber-500/15 text-amber-200",
  verified:
    "border-cyan-500/40 bg-cyan-500/15 text-cyan-200",
  sent_to_client:
    "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
  revision_requested:
    "border-rose-500/40 bg-rose-500/15 text-rose-200",
};

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function formatDateTime(iso?: string): string {
  if (!iso) return "Just now";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "Just now" : parsed.toLocaleString();
}

function formatShortDate(iso?: string): string {
  if (!iso) return "";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "" : parsed.toLocaleDateString();
}

/**
 * Admin Verification & Client Delivery Screen:
 * Admins review outputs submitted by Team Members, click Verify, and then click Send to
 * deliver the verified result straight into the Client's Message Box.
 */
export function AdminVerificationManager({
  deliverables,
  onRefresh,
  onOpenThread,
}: AdminVerificationManagerProps) {
  const [filter, setFilter] = useState<"all" | DeliverableStatus>(
    "pending_verification"
  );
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [clientEmailDraft, setClientEmailDraft] = useState<Record<string, string>>({});
  const [busyAction, setBusyAction] = useState<{
    id: string;
    action: "verify" | "request_revision" | "send_to_client" | "delete";
  } | null>(null);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");

  const filtered =
    filter === "all"
      ? deliverables
      : deliverables.filter((d) => d.status === filter);

  async function runAction(
    item: DeliverableSubmission,
    action: "verify" | "request_revision" | "send_to_client"
  ) {
    const targetClientEmail = (
      clientEmailDraft[item.id] !== undefined
        ? clientEmailDraft[item.id]
        : item.clientEmail || ""
    ).trim();

    if (action === "send_to_client" && !targetClientEmail) {
      setError(
        "Enter the client's email address below before delivering to their Message Box."
      );
      return;
    }

    setBusyAction({ id: item.id, action });
    setBanner("");
    setError("");

    try {
      const note =
        notesDraft[item.id] !== undefined
          ? notesDraft[item.id]
          : item.adminReviewNote || "";

      const res = await authFetch(`/api/deliverables/${item.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          action,
          adminReviewNote: note,
          ...(targetClientEmail ? { clientEmail: targetClientEmail } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update deliverable.");
      }

      setNotesDraft((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      if (targetClientEmail) {
        setClientEmailDraft((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }

      const resolvedRecipient = targetClientEmail || item.clientEmail || "the client";
      if (action === "verify") {
        setBanner(
          `Verified "${item.targetTitle}". Now click "Send to Client" to deliver it to ${resolvedRecipient}'s Message Box.`
        );
      } else if (action === "send_to_client") {
        setBanner(
          `Delivered verified result for "${item.targetTitle}" to ${resolvedRecipient}'s Message Box!`
        );
      } else {
        setBanner(`Revision requested on "${item.targetTitle}".`);
      }

      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to run verification action."
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleDelete(item: DeliverableSubmission) {
    if (!confirm(`Delete deliverable record for "${item.targetTitle}" permanently?`)) {
      return;
    }
    setBusyAction({ id: item.id, action: "delete" });
    setBanner("");
    setError("");
    try {
      const res = await authFetch(`/api/deliverables/${item.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete deliverable.");
      }
      setBanner(`Deleted deliverable record for "${item.targetTitle}".`);
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to delete deliverable."
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-violet-400" aria-hidden="true" />
            Deliverable Verification &amp; Client Send
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Review member outputs, click <strong>Verify Output</strong>, then trigger{" "}
            <strong>Send to Client</strong> to deliver directly to the client&apos;s
            Message Box.
          </p>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((tab) => {
          const count =
            tab.id === "all"
              ? deliverables.length
              : deliverables.filter((d) => d.status === tab.id).length;
          const active = filter === tab.id;
          return (
            <Button
              key={tab.id}
              variant={active ? "primary" : "secondary"}
              size="xs"
              onClick={() => setFilter(tab.id)}
            >
              {tab.label} ({count})
            </Button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setError("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {banner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {banner}
          </span>
          <button
            type="button"
            aria-label="Dismiss status message"
            onClick={() => setBanner("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl sm:rounded-3xl border border-dashed border-white/15 bg-[#11131A] p-8 sm:p-10 text-center text-sm text-gray-400">
          No outputs in this verification filter right now.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const noteValue =
              notesDraft[item.id] !== undefined
                ? notesDraft[item.id]
                : item.adminReviewNote || "";
            const clientEmailValue =
              clientEmailDraft[item.id] !== undefined
                ? clientEmailDraft[item.id]
                : item.clientEmail || "";
            const rowBusy = busyAction?.id === item.id;
            const activeAction = rowBusy ? busyAction?.action : null;
            const safeLiveUrl = safeExternalUrl(item.liveUrl);

            return (
              <div
                key={item.id}
                className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-base sm:text-lg font-bold text-white break-words">
                        {item.targetTitle}
                      </h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status.replaceAll("_", " ")}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 break-words">
                      Submitted by{" "}
                      <span className="text-cyan-300 font-medium break-all">
                        {item.submittedByName || item.submittedByEmail}
                      </span>{" "}
                      ({item.submittedByRole}) · Client:{" "}
                      <span className="text-violet-300 break-all">
                        {item.clientEmail || "Unlinked"}
                      </span>{" "}
                      · {formatDateTime(item.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    {onOpenThread && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() =>
                          onOpenThread(`${item.targetType}:${item.targetId}`)
                        }
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        Project Chat
                      </Button>
                    )}
                    <Button
                      variant="destructive"
                      size="xs"
                      loading={activeAction === "delete"}
                      disabled={rowBusy}
                      aria-label={`Delete deliverable ${item.targetTitle}`}
                      onClick={() => handleDelete(item)}
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                {/* Output Summary & Attachments */}
                <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 space-y-3">
                  <p className="text-xs sm:text-sm text-gray-200 whitespace-pre-wrap break-words">
                    {item.summary}
                  </p>
                  {(safeLiveUrl || item.artifactUrls.length > 0) && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {safeLiveUrl && (
                        <a
                          href={safeLiveUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-violet-500/35 bg-violet-600/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:text-white"
                        >
                          Preview Live Link
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                      {item.artifactUrls.map((art, i) => {
                        const safeArtUrl = safeExternalUrl(art.url);
                        if (!safeArtUrl) return null;
                        if (isImageMediaUrl(safeArtUrl, art.type)) {
                          return (
                            <div
                              key={`${safeArtUrl}-${i}`}
                              className="w-full sm:w-56 overflow-hidden rounded-xl border border-white/10 bg-[#06070A]"
                            >
                              <AutoResizeImage
                                src={safeArtUrl}
                                alt={art.label || `${item.targetTitle} output ${i + 1}`}
                                caption={item.summary}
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
                            key={`${safeArtUrl}-${i}`}
                            href={safeArtUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#11131A] px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-400/50"
                          >
                            <Paperclip className="w-3 h-3" aria-hidden="true" />
                            {art.label || `${art.type} #${i + 1}`}
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Verification Note, Optional Target Client Email & Action Buttons */}
                <div className="space-y-3 pt-1">
                  {!item.clientEmail && item.status !== "sent_to_client" && (
                    <div>
                      <label
                        htmlFor={`verify-client-email-${item.id}`}
                        className="block text-xs text-amber-300 mb-1"
                      >
                        Client Email (required to deliver project output to Client Message Box)
                      </label>
                      <input
                        id={`verify-client-email-${item.id}`}
                        type="email"
                        value={clientEmailValue}
                        onChange={(e) =>
                          setClientEmailDraft((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        placeholder="client@company.com"
                        className="w-full rounded-xl border border-amber-500/30 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  )}

                  <div>
                    <label
                      htmlFor={`verify-note-${item.id}`}
                      className="block text-xs text-gray-400 mb-1"
                    >
                      Admin Verification / Client Delivery Note
                    </label>
                    <input
                      id={`verify-note-${item.id}`}
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      placeholder="Optional note included when sending verified deliverable to Client..."
                      className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] text-gray-400">
                      {item.verifiedAt && (
                        <span>
                          Verified by {item.verifiedByEmail} on{" "}
                          {formatShortDate(item.verifiedAt)}
                        </span>
                      )}
                      {item.sentToClientAt && (
                        <span className="ml-2 text-emerald-300 font-medium">
                          · Sent to Client Box on{" "}
                          {formatShortDate(item.sentToClientAt)}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 ml-auto">
                      {item.status !== "verified" && item.status !== "sent_to_client" && (
                        <Button
                          variant="success"
                          size="sm"
                          loading={activeAction === "verify"}
                          disabled={rowBusy}
                          onClick={() => runAction(item, "verify")}
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          Verify Output
                        </Button>
                      )}

                      {item.status === "verified" && (
                        <Button
                          variant="primary"
                          size="sm"
                          loading={activeAction === "send_to_client"}
                          disabled={rowBusy}
                          onClick={() => runAction(item, "send_to_client")}
                        >
                          <Send className="w-4 h-4" aria-hidden="true" />
                          Send to Client Message Box
                        </Button>
                      )}

                      {item.status !== "sent_to_client" && (
                        <Button
                          variant="destructive"
                          size="sm"
                          loading={activeAction === "request_revision"}
                          disabled={rowBusy}
                          onClick={() => runAction(item, "request_revision")}
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          Request Revision
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
