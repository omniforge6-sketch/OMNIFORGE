"use client";

import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { authFetch } from "@/lib/api-client";
import type { RequestType, ServiceItem } from "@/types/domain";

interface HireUsModalProps {
  open: boolean;
  onClose: () => void;
  services: ServiceItem[];
  preselectedServiceId?: string;
  preselectedSubject?: string;
  requestType?: RequestType;
  referenceProjectId?: string;
  referenceProjectTitle?: string;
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
  requestType = "custom",
  referenceProjectId,
  referenceProjectTitle,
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
  const prevUserEmailRef = useRef<string>("");

  useEffect(() => {
    const email = user?.email || "";
    if (!email) {
      prevUserEmailRef.current = "";
      return;
    }
    if (prevUserEmailRef.current !== email) {
      prevUserEmailRef.current = email;
      setClientName(user?.displayName || "");
      setClientEmail(email);
    }
  }, [user?.email, user?.displayName]);

  useEffect(() => {
    if (!open) {
      setSelectedIds([]);
      setCustomService("");
      setBudget(BUDGET_OPTIONS[1]);
      setTimeline(TIMELINE_OPTIONS[1]);
      setRequirements("");
      setError("");
      setSuccessInfo(null);
      return;
    }
    setSelectedIds(preselectedServiceId ? [preselectedServiceId] : []);
    if (referenceProjectTitle) {
      setCustomService(referenceProjectTitle);
      setRequirements(
        `Requesting a build based on existing project showcase: "${referenceProjectTitle}".\n`
      );
    } else if (preselectedSubject) {
      setCustomService(preselectedSubject);
      setRequirements(
        `Requesting enterprise details / order quote for: ${preselectedSubject}\n`
      );
    } else {
      setCustomService("");
      setRequirements("");
    }
  }, [open, preselectedServiceId, preselectedSubject, referenceProjectTitle]);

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
          requestType: referenceProjectId ? "existing_project" : requestType,
          referenceProjectId,
          referenceProjectTitle,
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

      const data = await res.json().catch(() => ({}));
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
    setSelectedIds([]);
    setBudget(BUDGET_OPTIONS[1]);
    setTimeline(TIMELINE_OPTIONS[1]);
    setRequirements("");
    setCustomService("");
    setError("");
    onClose();
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleResetAndClose}
      titleId="hire-modal-title"
      closeLabel="Close project request dialog"
      maxWidthClass="max-w-2xl"
    >
      {successInfo ? (
        <div role="status" aria-live="polite" className="py-8 text-center space-y-4">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center">
              <CheckCircle2 className="w-7 h-7 text-violet-400" aria-hidden="true" />
            </div>
            <h3 id="hire-modal-title" className="font-display text-2xl font-bold text-white">
              Project Brief Received
            </h3>
            <p className="text-sm text-gray-300 max-w-md mx-auto">
              Your inquiry has been saved to our database. Sign in with{" "}
              <span className="text-violet-300 font-medium">{clientEmail}</span> anytime
              to track its live progress in your Client Portal.
            </p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-gray-300">
              <Mail className="w-4 h-4 text-violet-400" aria-hidden="true" />
              {successInfo.emailSent
                ? "Admins were notified immediately via Gmail SMTP."
                : `Saved in Admin Inbox (SMTP note: ${successInfo.warning || "pending configuration"}).`}
            </div>
            <div className="pt-2">
              <Button variant="primary" size="md" onClick={handleResetAndClose}>
                Done
              </Button>
            </div>
          </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-5">
            <div className="pr-10">
              <span className="inline-flex items-center px-3 py-1 rounded-full bg-violet-600/15 border border-violet-500/30 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                {referenceProjectTitle
                  ? `Send Request to Build · ${referenceProjectTitle}`
                  : "Submit Custom Project Request"}
              </span>
              <h2 id="hire-modal-title" className="mt-2 font-display text-2xl font-bold text-white">
                {referenceProjectTitle
                  ? `Request to build: ${referenceProjectTitle}`
                  : "Tell us what you want to build"}
              </h2>
              <p className="mt-1 text-sm text-gray-400">
                All requests route straight to an Admin, who can work directly,
                assign another Admin, or assign a team of Members.
              </p>
            </div>

            {error && (
              <div role="alert" aria-live="assertive" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="hire-client-name" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Your Name *
                </label>
                <input
                  id="hire-client-name"
                  type="text"
                  required
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="hire-client-email" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Email Address *
                </label>
                <input
                  id="hire-client-email"
                  type="email"
                  required
                  value={clientEmail}
                  onChange={(e) => setClientEmail(e.target.value)}
                  placeholder="alex@company.com"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="hire-company" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Company / Brand
                </label>
                <input
                  id="hire-company"
                  type="text"
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Optional"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="hire-phone" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  id="hire-phone"
                  type="text"
                  value={clientPhone}
                  onChange={(e) => setClientPhone(e.target.value)}
                  placeholder="+1 / +91 ..."
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="hire-custom-service" className="block text-xs font-medium text-gray-300 mb-2">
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
                        aria-pressed={active}
                        onClick={() => toggleService(svc.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition cursor-pointer ${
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
                  id="hire-custom-service"
                  type="text"
                  value={customService}
                  onChange={(e) => setCustomService(e.target.value)}
                  placeholder="e.g., Web Development, IoT Hardware, Video Editing, Room Decoration"
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="hire-budget" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Estimated Budget
                </label>
                <select
                  id="hire-budget"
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
                <label htmlFor="hire-timeline" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Target Timeline
                </label>
                <select
                  id="hire-timeline"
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
              <label htmlFor="hire-requirements" className="block text-xs font-medium text-gray-300 mb-1.5">
                Project Requirements &amp; Goals *
              </label>
              <textarea
                id="hire-requirements"
                required
                rows={4}
                value={requirements}
                onChange={(e) => setRequirements(e.target.value)}
                placeholder="Describe your website features, IoT hardware setup, video style, or room transformation dimensions..."
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-500 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 sm:gap-3 pt-2">
              <Button
                variant="secondary"
                size="md"
                onClick={handleResetAndClose}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={submitting}
                className="w-full sm:w-auto"
              >
                {!submitting && <Send className="w-4 h-4" aria-hidden="true" />}
                {submitting ? "Sending Request..." : "Submit Project Request"}
              </Button>
            </div>
        </form>
      )}
    </ModalDialog>
  );
}
