"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Loader2, Mail, Send, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import type { ServiceItem } from "@/types/domain";

interface HireUsModalProps {
  open: boolean;
  onClose: () => void;
  services: ServiceItem[];
  preselectedServiceId?: string;
  preselectedSubject?: string;
}

const BUDGET_OPTIONS = [
  "Under $1,000",
  "$1,000 – $3,000",
  "$3,000 – $8,000",
  "$8,000 – $20,000",
  "$20,000+",
];

const TIMELINE_OPTIONS = [
  "ASAP (1–2 weeks)",
  "Standard (3–6 weeks)",
  "Quarter Roadmap (2–3 months)",
  "Flexible",
];

export function HireUsModal({
  open,
  onClose,
  services,
  preselectedServiceId,
  preselectedSubject,
}: HireUsModalProps) {
  const { user } = useAuth();
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [company, setCompany] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customService, setCustomService] = useState("");
  const [budget, setBudget] = useState(BUDGET_OPTIONS[1]);
  const [timeline, setTimeline] = useState(TIMELINE_OPTIONS[1]);
  const [requirements, setRequirements] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successInfo, setSuccessInfo] = useState<{
    emailSent: boolean;
    warning?: string;
  } | null>(null);

  useEffect(() => {
    if (user) {
      setClientName((prev) => prev || user.displayName || "");
      setClientEmail((prev) => prev || user.email || "");
    }
  }, [user]);

  useEffect(() => {
    if (open && preselectedServiceId) {
      setSelectedIds((prev) =>
        prev.includes(preselectedServiceId) ? prev : [...prev, preselectedServiceId]
      );
    }
  }, [open, preselectedServiceId]);

  useEffect(() => {
    if (!open) return;
    if (preselectedSubject) {
      setCustomService(preselectedSubject);
      setRequirements((prev) =>
        prev.trim()
          ? prev
          : `Requesting enterprise details / order quote for: ${preselectedSubject}\n`
      );
    } else {
      setCustomService("");
    }
  }, [open, preselectedSubject]);

  if (!open) return null;

  function toggleService(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");

    try {
      const selectedTitles = services
        .filter((s) => selectedIds.includes(s.id))
        .map((s) => s.title);

      if (customService.trim()) {
        selectedTitles.push(customService.trim());
      }

      const res = await authFetch("/api/leads", {
        method: "POST",
        body: JSON.stringify({
          clientName,
          clientEmail,
          clientPhone,
          company,
          serviceIds: selectedIds,
          serviceTitles: selectedTitles,
          budget,
          timeline,
          requirements,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to submit request.");
      }

      setSuccessInfo({
        emailSent: Boolean(data.emailNotificationSent),
        warning: data.emailNotificationWarning,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send inquiry.");
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetAndClose() {
    setSuccessInfo(null);
    setRequirements("");
    setCustomService("");
    setError("");
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl border border-white/10 bg-[#11131A] p-4 sm:p-8 shadow-2xl my-auto">
        <button
          type="button"
          onClick={handleResetAndClose}
          className="absolute right-3.5 top-3.5 sm:right-4 sm:top-4 p-2 rounded-xl border border-white/10 bg-[#11131A]/90 text-gray-400 hover:text-white transition"
          aria-label="Close modal"
        >
          <X className="w-4 h-4" />
        </button>

        {successInfo ? (
          <div className="py-8 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-violet-400" />
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              Project Brief Received
            </h3>
            <p className="text-sm text-gray-300 max-w-md mx-auto">
              Your inquiry has been saved to our database. Sign in with{" "}
              <span className="text-violet-300 font-medium">{clientEmail}</span> anytime
              to track its live progress in your Client Portal.
            </p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-gray-300">
              <Mail className="w-4 h-4 text-violet-400" />
              {successInfo.emailSent
                ? "Admins were notified immediately via Gmail SMTP."
                : `Saved in Admin Inbox (SMTP note: ${successInfo.warning || "pending configuration"}).`}
            </div>
            <div className="pt-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="px-6 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white transition"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-violet-600/15 border border-violet-500/30 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                Start a Project
              </span>
              <h2 className="mt-2 font-display text-2xl font-bold text-white">
                Tell us what you want to build
              </h2>
              <p className="mt-1 text-sm text-gray-400">
                Submissions go directly to our team database and trigger instant Admin
                notifications.
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Your Name *
                </label>
                <input
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Company / Brand
                </label>
                <input
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="+1 / +91 ..."
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-2">
                Select Services Needed
              </label>
              {services.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {services.map((svc) => {
                    const active = selectedIds.includes(svc.id);
                    return (
                      <button
                        key={svc.id}
                        type="button"
                        onClick={() => toggleService(svc.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition ${
                          active
                            ? "border-violet-500 bg-violet-600/25 text-white"
                            : "border-white/10 bg-[#0B0C10] text-gray-400 hover:text-white hover:border-white/25"
                        }`}
                      >
                        {svc.title}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={customService}
                  onChange={(e) => setCustomService(e.target.value)}
                  placeholder="e.g., Web Development, IoT Hardware, Video Editing, Room Decoration"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Estimated Budget
                </label>
                <select
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  {BUDGET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-300 mb-1.5">
                  Target Timeline
                </label>
                <select
                  value={timeline}
                  onChange={(e) => setTimeline(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  {TIMELINE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-300 mb-1.5">
                Project Requirements & Goals *
              </label>
              <textarea
                required
                rows={4}
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="Describe your website features, IoT hardware setup, video style, or room transformation dimensions..."
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-600 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <button
                type="button"
                onClick={handleResetAndClose}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-white/10 text-xs font-medium text-gray-300 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.45)] transition disabled:opacity-60 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {submitting ? "Sending Inquiry..." : "Submit Project Request"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
