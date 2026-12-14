"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Mail, MailWarning, Save, Trash2 } from "lucide-react";
import { authFetch } from "@/lib/api-client";
import type { LeadItem, LeadStatus, RoleAssignment } from "@/types/domain";

interface AdminLeadsManagerProps {
  leads: LeadItem[];
  members: RoleAssignment[];
  onRefresh: () => Promise<void>;
}

const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "reviewing",
  "in_progress",
  "completed",
  "archived",
];

export function AdminLeadsManager({
  leads,
  members,
  onRefresh,
}: AdminLeadsManagerProps) {
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);

  const filteredLeads = useMemo(() => {
    if (filterStatus === "all") return leads;
    return leads.filter((l) => l.status === filterStatus);
  }, [leads, filterStatus]);

  async function updateLead(
    id: string,
    payload: {
      status?: LeadStatus;
      assignedMemberEmails?: string[];
      internalNotes?: string;
    }
  ) {
    setSavingId(id);
    setSavedId(null);
    try {
      const res = await authFetch(`/api/leads/${id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        setSavedId(id);
        await onRefresh();
      }
    } finally {
      setSavingId(null);
    }
  }

  async function deleteLead(id: string) {
    if (!confirm("Delete this client lead message permanently?")) return;
    const res = await authFetch(`/api/leads/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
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

        <div className="flex flex-wrap gap-1.5">
          {["all", ...LEAD_STATUSES].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setFilterStatus(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-medium border capitalize transition cursor-pointer ${
                filterStatus === st
                  ? "border-violet-500 bg-violet-600/20 text-white"
                  : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
              }`}
            >
              {st.replace("_", " ")}
            </button>
          ))}
        </div>
      </div>

      {filteredLeads.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
          No client messages match this filter.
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
                      <span>
                        {new Date(lead.createdAt).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={lead.status}
                      disabled={savingId === lead.id}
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
                    <button
                      type="button"
                      onClick={() => deleteLead(lead.id)}
                      className="p-2 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 transition cursor-pointer"
                      title="Delete lead"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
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

                {members.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-gray-400">
                      Assign Team Members:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {members.map((m) => {
                        const assigned = (lead.assignedMemberEmails || []).includes(
                          m.email
                        );
                        return (
                          <button
                            key={m.email}
                            type="button"
                            onClick={() => {
                              const next = assigned
                                ? lead.assignedMemberEmails.filter((e) => e !== m.email)
                                : [...(lead.assignedMemberEmails || []), m.email];
                              updateLead(lead.id, { assignedMemberEmails: next });
                            }}
                            className={`px-3 py-1 rounded-xl text-xs border transition cursor-pointer ${
                              assigned
                                ? "border-cyan-500 bg-cyan-500/20 text-cyan-200"
                                : "border-white/10 bg-[#0B0C10] text-gray-400 hover:text-white"
                            }`}
                          >
                            {m.name || m.email}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={currentNotes}
                    onChange={(e) =>
                      setNotesDraft((prev) => ({ ...prev, [lead.id]: e.target.value }))
                    }
                    placeholder="Internal admin/member notes..."
                    className="flex-1 rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={savingId === lead.id}
                    onClick={() =>
                      updateLead(lead.id, { internalNotes: currentNotes })
                    }
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-violet-500/40 bg-violet-600/15 hover:bg-violet-600/25 text-xs font-medium text-violet-200 transition cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savedId === lead.id ? "Saved Note" : "Save Note"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
