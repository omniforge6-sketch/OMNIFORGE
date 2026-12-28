"use client";

import { useMemo, useState } from "react";
import {
  CheckCircle2,
  Mail,
  MailWarning,
  MessageSquare,
  Save,
  Search,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { useDebouncedValue } from "@/lib/use-debounce";
import type {
  LeadItem,
  LeadStatus,
  LeadWorkMode,
  RoleAssignment,
} from "@/types/domain";

interface AdminLeadsManagerProps {
  leads: LeadItem[];
  members: RoleAssignment[];
  admins?: RoleAssignment[];
  currentAdminEmail?: string;
  onRefresh: () => Promise<void>;
  onManageRoles?: () => void;
  onOpenThread?: (threadId: string) => void;
}

const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "reviewing",
  "in_progress",
  "completed",
  "archived",
];

function formatTimestamp(iso?: string): string {
  if (!iso) return "Just now";
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? "Just now" : parsed.toLocaleString();
}

export function AdminLeadsManager({
  leads,
  members,
  admins = [],
  currentAdminEmail = "",
  onRefresh,
  onManageRoles,
  onOpenThread,
}: AdminLeadsManagerProps) {
  const toast = useToast();
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery, 200);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [savedNoteId, setSavedNoteId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const filteredLeads = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return leads.filter((l) => {
      if (filterStatus !== "all" && l.status !== filterStatus) return false;
      if (!q) return true;
      return (
        (l.clientName || "").toLowerCase().includes(q) ||
        (l.clientEmail || "").toLowerCase().includes(q) ||
        (l.company || "").toLowerCase().includes(q) ||
        (l.requirements || "").toLowerCase().includes(q) ||
        (l.referenceProjectTitle || "").toLowerCase().includes(q) ||
        (l.serviceTitles || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [leads, filterStatus, debouncedQuery]);

  async function updateLead(
    id: string,
    payload: {
      status?: LeadStatus;
      workMode?: LeadWorkMode;
      assignedAdminEmails?: string[];
      assignedMemberEmails?: string[];
      internalNotes?: string;
    }
  ) {
    const targetLead = leads.find((l) => l.id === id);
    const previousStatus = targetLead?.status;
    setSavingId(id);
    setError("");
    if (payload.internalNotes !== undefined) {
      setSavedNoteId(null);
    }
    try {
      const res = await authFetch(`/api/leads/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to update lead.");
      }
      if (payload.internalNotes !== undefined) {
        setSavedNoteId(id);
        setNotesDraft((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
        toast.success("Internal lead notes saved");
      } else if (payload.status && previousStatus && payload.status !== previousStatus) {
        const nextStatusLabel = payload.status.replace("_", " ");
        toast.success(
          `Lead marked as ${nextStatusLabel}`,
          targetLead?.clientName ? `Request from ${targetLead.clientName}` : undefined,
          {
            label: "Undo",
            onClick: async () => {
              const undoRes = await authFetch(`/api/leads/${id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: previousStatus }),
              });
              const undoData = await undoRes.json().catch(() => ({}));
              if (!undoRes.ok) {
                throw new Error(undoData.error || "Unable to restore previous lead status.");
              }
              await onRefresh();
              toast.info("Lead status restored", `Reverted to "${previousStatus.replace("_", " ")}".`);
            },
          }
        );
      } else {
        toast.success("Lead assignment updated");
      }
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update lead.";
      setError(msg);
      toast.error("Failed to update lead", msg);
    } finally {
      setSavingId(null);
    }
  }

  async function deleteLead(id: string) {
    if (!confirm("Delete this client lead message permanently?")) return;
    setDeletingId(id);
    setError("");
    try {
      const res = await authFetch(`/api/leads/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete lead.");
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete lead.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">
            Client Leads & &ldquo;Hire Us&rdquo; Messages
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Review project inquiries saved in Firestore, assign Members, and track
            Gmail SMTP admin notification status.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Search client leads"
              placeholder="Search name, email, brief..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear lead search"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["all", ...LEAD_STATUSES].map((st) => (
              <Button
                key={st}
                variant={filterStatus === st ? "primary" : "secondary"}
                size="xs"
                onClick={() => setFilterStatus(st)}
                className="capitalize"
              >
                {st.replace("_", " ")}
              </Button>
            ))}
          </div>
        </div>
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
            onClick={() => setError("")}
            aria-label="Dismiss lead error"
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {filteredLeads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center space-y-2.5 text-sm text-gray-400">
          <p>
            {debouncedQuery.trim()
              ? `No client messages match "${debouncedQuery.trim()}".`
              : "No client messages match this filter."}
          </p>
          {(filterStatus !== "all" || searchQuery.trim()) && (
            <Button
              variant="secondary"
              size="xs"
              onClick={() => {
                setFilterStatus("all");
                setSearchQuery("");
              }}
            >
              Reset Filters
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filteredLeads.map((lead) => {
            const currentNotes =
              notesDraft[lead.id] !== undefined
                ? notesDraft[lead.id]
                : lead.internalNotes || "";

            return (
              <div
                key={lead.id}
                className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-bold text-white">
                        {lead.clientName}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold border ${
                          lead.requestType === "existing_project"
                            ? "bg-cyan-500/15 border-cyan-500/35 text-cyan-200"
                            : "bg-violet-500/15 border-violet-500/35 text-violet-200"
                        }`}
                      >
                        {lead.requestType === "existing_project"
                          ? `Build Request${lead.referenceProjectTitle ? `: ${lead.referenceProjectTitle}` : ""}`
                          : "Custom Idea"}
                      </span>
                      {lead.company && (
                        <span className="text-xs text-gray-400">
                          · {lead.company}
                        </span>
                      )}
                      {lead.emailNotificationSent ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] text-emerald-300">
                          <CheckCircle2 className="w-3 h-3" />
                          Gmail Alert Sent
                        </span>
                      ) : (
                        <span
                          title={lead.emailNotificationError || "SMTP not configured"}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] text-amber-300"
                        >
                          <MailWarning className="w-3 h-3" />
                          Email Pending Config
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-400">
                      <span className="inline-flex items-center gap-1 text-violet-300 break-all">
                        <Mail className="w-3.5 h-3.5 shrink-0" />
                        {lead.clientEmail}
                      </span>
                      {lead.clientPhone && <span>{lead.clientPhone}</span>}
                      <span>{formatTimestamp(lead.createdAt)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {onOpenThread && (
                      <Button
                        variant="outline"
                        size="xs"
                        onClick={() => onOpenThread(`lead:${lead.id}`)}
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        Project Chat
                      </Button>
                    )}
                    <select
                      aria-label={`Lead status for ${lead.clientName}`}
                      value={lead.status}
                      disabled={savingId === lead.id || deletingId === lead.id}
                      onChange={(e) =>
                        updateLead(lead.id, { status: e.target.value as LeadStatus })
                      }
                      className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white"
                    >
                      {LEAD_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="destructive"
                      size="xs"
                      loading={deletingId === lead.id}
                      disabled={savingId === lead.id || deletingId === lead.id}
                      onClick={() => deleteLead(lead.id)}
                      aria-label={`Delete lead from ${lead.clientName}`}
                      title="Delete lead"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  {lead.serviceTitles?.map((title) => (
                    <span
                      key={title}
                      className="rounded-full bg-violet-600/15 border border-violet-500/30 px-3 py-1 text-violet-200"
                    >
                      {title}
                    </span>
                  ))}
                  {lead.budget && (
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-gray-300">
                      Budget: {lead.budget}
                    </span>
                  )}
                  {lead.timeline && (
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-gray-300">
                      Timeline: {lead.timeline}
                    </span>
                  )}
                </div>

                <div className="rounded-2xl border border-white/[0.06] bg-[#0B0C10] p-4 text-sm text-gray-200 whitespace-pre-wrap">
                  {lead.requirements}
                </div>

                {/* Admin Authority Routing Panel: Direct Work / Assign Admin / Assign Team */}
                <div className="rounded-2xl border border-violet-500/20 bg-[#0B0C10] p-3.5 sm:p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-white">
                        Admin Workflow Authority
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] font-mono text-violet-300 uppercase">
                        {lead.workMode === "admin_direct"
                          ? "Admin Working Directly"
                          : lead.workMode === "assigned_admin"
                            ? "Assigned to Admin"
                            : lead.workMode === "team_members" ||
                                (lead.assignedMemberEmails?.length || 0) > 0
                              ? "Team Members Assigned"
                              : "Awaiting Routing"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {currentAdminEmail && (
                        <Button
                          variant={
                            lead.workMode === "admin_direct" ? "primary" : "outline"
                          }
                          size="xs"
                          loading={savingId === lead.id}
                          onClick={() => {
                            const existingAdmins = lead.assignedAdminEmails || [];
                            const nextAdmins = existingAdmins
                              .map((e) => e.toLowerCase())
                              .includes(currentAdminEmail.toLowerCase())
                              ? existingAdmins
                              : [...existingAdmins, currentAdminEmail];
                            updateLead(lead.id, {
                              workMode: "admin_direct",
                              assignedAdminEmails: nextAdmins,
                              status:
                                lead.status === "new" ? "in_progress" : lead.status,
                            });
                          }}
                        >
                          <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                          Work Directly
                        </Button>
                      )}
                      {onManageRoles && (
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={onManageRoles}
                        >
                          Manage Admins &amp; Members →
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Assign Another Admin */}
                  {admins.length > 0 && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-medium text-gray-400 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                        Assign Admin Owner:
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {admins.map((adm) => {
                          const selected = (lead.assignedAdminEmails || [])
                            .map((e) => e.toLowerCase())
                            .includes(adm.email.toLowerCase());
                          return (
                            <Button
                              key={adm.email}
                              variant={selected ? "primary" : "secondary"}
                              size="xs"
                              disabled={savingId === lead.id}
                                onClick={() => {
                                  const currentAdmins = lead.assignedAdminEmails || [];
                                  const nextAdmins = selected
                                    ? currentAdmins.filter(
                                        (e) =>
                                          e.toLowerCase() !== adm.email.toLowerCase()
                                      )
                                    : [...currentAdmins, adm.email];
                                  const hasSelfAdmin = Boolean(
                                    currentAdminEmail &&
                                      nextAdmins.some(
                                        (e) =>
                                          e.toLowerCase() ===
                                          currentAdminEmail.toLowerCase()
                                      )
                                  );
                                  updateLead(lead.id, {
                                    assignedAdminEmails: nextAdmins,
                                    workMode:
                                      nextAdmins.length > 0
                                        ? hasSelfAdmin
                                          ? "admin_direct"
                                          : "assigned_admin"
                                        : (lead.assignedMemberEmails?.length || 0) > 0
                                          ? "team_members"
                                          : "unassigned",
                                    status:
                                      lead.status === "new" && nextAdmins.length > 0
                                        ? "in_progress"
                                        : lead.status,
                                  });
                                }}
                              >
                                <span className="max-w-[200px] truncate">
                                  {adm.name || adm.email}
                                </span>
                              </Button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Assign Team of Members */}
                  <div className="space-y-1.5 pt-2 border-t border-white/[0.06]">
                    <p className="text-[11px] font-medium text-gray-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                      Assign Team Members (appears in their Member Workspace):
                    </p>
                    {members.length === 0 ? (
                      <p className="text-xs text-gray-400">
                        No active Members yet. Add an email with role{" "}
                        <strong className="text-cyan-300">Member</strong> in{" "}
                        <strong className="text-white">Admin &amp; Member Lists</strong>{" "}
                        first.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((m) => {
                          const assigned = (lead.assignedMemberEmails || [])
                            .map((e) => e.toLowerCase())
                            .includes(m.email.toLowerCase());
                          return (
                            <button
                              key={m.email}
                              type="button"
                              disabled={savingId === lead.id}
                                onClick={() => {
                                  const next = assigned
                                    ? (lead.assignedMemberEmails || []).filter(
                                        (e) =>
                                          e.toLowerCase() !== m.email.toLowerCase()
                                      )
                                    : [...(lead.assignedMemberEmails || []), m.email];
                                  const hasAdmins =
                                    (lead.assignedAdminEmails?.length || 0) > 0;
                                  const hasSelfAdmin = Boolean(
                                    currentAdminEmail &&
                                      (lead.assignedAdminEmails || []).some(
                                        (e) =>
                                          e.toLowerCase() ===
                                          currentAdminEmail.toLowerCase()
                                      )
                                  );
                                  updateLead(lead.id, {
                                    assignedMemberEmails: next,
                                    workMode:
                                      next.length > 0
                                        ? "team_members"
                                        : hasAdmins
                                          ? hasSelfAdmin
                                            ? "admin_direct"
                                            : "assigned_admin"
                                          : "unassigned",
                                    status:
                                      lead.status === "new" && next.length > 0
                                        ? "in_progress"
                                        : lead.status,
                                  });
                                }}
                                className={`min-h-[30px] max-w-full px-3 py-1 rounded-lg text-[11px] font-semibold border transition cursor-pointer ${
                                  assigned
                                    ? "border-cyan-500 bg-cyan-500/20 text-cyan-100"
                                    : "border-white/10 bg-[#161923] text-gray-300 hover:text-white hover:border-white/25"
                                }`}
                              >
                                <span className="block max-w-[200px] truncate">
                                  {m.name || m.email}
                                </span>
                              </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    aria-label={`Internal notes for ${lead.clientName}`}
                    value={currentNotes}
                    onChange={(e) => {
                      if (savedNoteId === lead.id) setSavedNoteId(null);
                      setNotesDraft((prev) => ({ ...prev, [lead.id]: e.target.value }));
                    }}
                    placeholder="Internal admin/member notes..."
                    className="flex-1 rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    loading={savingId === lead.id}
                    onClick={() =>
                      updateLead(lead.id, { internalNotes: currentNotes })
                    }
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    {savedNoteId === lead.id ? "Saved Note" : "Save Note"}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
