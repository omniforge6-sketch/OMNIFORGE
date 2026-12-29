"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Mail, Send } from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/context/AuthContext";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { isValidEmailAddress } from "@/lib/validation-core";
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

const CUSTOM_BUDGET_OPTION = "Custom Amount";

const BUDGET_OPTIONS = [
  "Under $1,000",
  "$1,000 – $3,000",
  "$3,000 – $8,000",
  "$8,000 – $20,000",
  "$20,000+",
  CUSTOM_BUDGET_OPTION,
];

const BUDGET_CURRENCIES = [
  { symbol: "$", label: "USD ($)" },
  { symbol: "₹", label: "INR (₹)" },
  { symbol: "€", label: "EUR (€)" },
  { symbol: "£", label: "GBP (£)" },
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
  const toast = useToast();
  const [clientName, setClientName] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [company, setCompany] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [customService, setCustomService] = useState("");
  const [budget, setBudget] = useState(BUDGET_OPTIONS[1]);
  const [customBudgetAmount, setCustomBudgetAmount] = useState("");
  const [customBudgetCurrency, setCustomBudgetCurrency] = useState("$");
  const [timeline, setTimeline] = useState(TIMELINE_OPTIONS[1]);
  const [requirements, setRequirements] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [organizationUrl, setOrganizationUrl] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    clientName?: string;
    clientEmail?: string;
    clientPhone?: string;
    budget?: string;
    requirements?: string;
  }>({});
  const [successInfo, setSuccessInfo] = useState<{
    emailSent: boolean;
    warning?: string;
  } | null>(null);
  const prevUserEmailRef = useRef<string>("");
  const submitIdemKeyRef = useRef<string>("");
  const formStartedAtRef = useRef<number>(Date.now());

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
      setCustomBudgetAmount("");
      setCustomBudgetCurrency("$");
      setTimeline(TIMELINE_OPTIONS[1]);
      setRequirements("");
      setOrganizationUrl("");
      setCaptchaToken("");
      setError("");
      setFieldErrors({});
      setSuccessInfo(null);
      submitIdemKeyRef.current = "";
      return;
    }
    formStartedAtRef.current = Date.now();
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
    setError("");

    const nextFieldErrors: {
      clientName?: string;
      clientEmail?: string;
      clientPhone?: string;
      budget?: string;
      requirements?: string;
    } = {};

    if (!clientName.trim() || clientName.trim().length < 2) {
      nextFieldErrors.clientName = "Enter your full name (at least 2 characters).";
    }
    if (!isValidEmailAddress(clientEmail)) {
      nextFieldErrors.clientEmail =
        "Enter a valid email address (for example, name@company.com).";
    }
    if (
      clientPhone.trim() &&
      !/^[+\d\s().-]{7,24}$/.test(clientPhone.trim())
    ) {
      nextFieldErrors.clientPhone =
        "Use digits with optional +, spaces, or dashes (7–24 characters).";
    }
    if (budget === CUSTOM_BUDGET_OPTION && !customBudgetAmount.trim()) {
      nextFieldErrors.budget = "Enter the custom budget amount you offer.";
    }
    if (!requirements.trim() || requirements.trim().length < 10) {
      nextFieldErrors.requirements =
        "Please share at least 10 characters describing what you want to build.";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError("Please fix the highlighted fields below before submitting.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const selectedTitles = services
        .filter((s) => selectedIds.includes(s.id))
        .map((s) => s.title);

      if (customService.trim()) {
        selectedTitles.push(customService.trim());
      }

      if (!submitIdemKeyRef.current) {
        submitIdemKeyRef.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `lead-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

      const rawCustomAmount = customBudgetAmount.trim();
      const submittedBudget =
        budget === CUSTOM_BUDGET_OPTION
          ? /^[$₹€£]|^(?:usd|inr|eur|gbp)\b/i.test(rawCustomAmount)
            ? rawCustomAmount.slice(0, 80)
            : `${customBudgetCurrency}${rawCustomAmount}`.slice(0, 80)
          : budget;

      const res = await authFetch("/api/leads", {
        method: "POST",
        headers: {
          "Idempotency-Key": submitIdemKeyRef.current,
        },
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
          budget: submittedBudget,
          timeline,
          requirements,
          organizationUrl,
          formStartedAt: formStartedAtRef.current,
          ...(captchaToken ? { captchaToken } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        submitIdemKeyRef.current = "";
        setCaptchaReset((prev) => prev + 1);
        throw new Error(data.error || "Unable to submit request.");
      }

      submitIdemKeyRef.current = "";
      setSuccessInfo({
        emailSent: Boolean(data.emailNotificationSent),
        warning: data.emailNotificationWarning,
      });
      toast.success("Project request submitted", "Track updates anytime in your Client Portal.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send inquiry.";
      setError(msg);
      toast.error("Could not send request", msg);
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetAndClose() {
    setSuccessInfo(null);
    setSelectedIds([]);
    setBudget(BUDGET_OPTIONS[1]);
    setCustomBudgetAmount("");
    setCustomBudgetCurrency("$");
    setTimeline(TIMELINE_OPTIONS[1]);
    setRequirements("");
    setCustomService("");
    setError("");
    setFieldErrors({});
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
              Your project request has been received. Sign in with{" "}
              <span className="text-violet-300 font-medium">{clientEmail}</span> anytime
              to track updates in your Client Portal.
            </p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-gray-300">
              <Mail className="w-4 h-4 text-violet-400" aria-hidden="true" />
              {successInfo.emailSent
                ? "Our team has been notified and will follow up promptly."
                : "Saved in our team inbox for review."}
            </div>
            <div className="pt-2">
              <Button variant="primary" size="md" onClick={handleResetAndClose}>
                Done
              </Button>
            </div>
          </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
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
                Share what you need — we will review your brief and respond with next
                steps, timeline, and pricing.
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
                  aria-invalid={Boolean(fieldErrors.clientName)}
                  aria-describedby={fieldErrors.clientName ? "hire-client-name-err" : undefined}
                  value={clientName}
                  onChange={(e) => {
                    setClientName(e.target.value);
                    if (fieldErrors.clientName) {
                      setFieldErrors((p) => ({ ...p, clientName: undefined }));
                    }
                  }}
                  placeholder="Alex Rivera"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.clientName
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.clientName && (
                  <p id="hire-client-name-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.clientName}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="hire-client-email" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Email Address *
                </label>
                <input
                  id="hire-client-email"
                  type="email"
                  required
                  aria-invalid={Boolean(fieldErrors.clientEmail)}
                  aria-describedby={fieldErrors.clientEmail ? "hire-client-email-err" : undefined}
                  value={clientEmail}
                  onChange={(e) => {
                    setClientEmail(e.target.value);
                    if (fieldErrors.clientEmail) {
                      setFieldErrors((p) => ({ ...p, clientEmail: undefined }));
                    }
                  }}
                  placeholder="alex@company.com"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.clientEmail
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.clientEmail && (
                  <p id="hire-client-email-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.clientEmail}
                  </p>
                )}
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
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="hire-phone" className="block text-xs font-medium text-gray-300 mb-1.5">
                  Phone / WhatsApp
                </label>
                <input
                  id="hire-phone"
                  type="text"
                  aria-invalid={Boolean(fieldErrors.clientPhone)}
                  aria-describedby={fieldErrors.clientPhone ? "hire-phone-err" : undefined}
                  value={clientPhone}
                  onChange={(e) => {
                    setClientPhone(e.target.value);
                    if (fieldErrors.clientPhone) {
                      setFieldErrors((p) => ({ ...p, clientPhone: undefined }));
                    }
                  }}
                  placeholder="+1 / +91 ..."
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.clientPhone
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.clientPhone && (
                  <p id="hire-phone-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.clientPhone}
                  </p>
                )}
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
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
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
                  onChange={(e) => {
                    setBudget(e.target.value);
                    if (fieldErrors.budget) {
                      setFieldErrors((prev) => ({ ...prev, budget: undefined }));
                    }
                  }}
                  className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
                >
                  {BUDGET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
                {budget === CUSTOM_BUDGET_OPTION && (
                  <div className="mt-2 space-y-1.5">
                    <div className="flex items-center gap-2">
                      <select
                        aria-label="Custom budget currency"
                        value={customBudgetCurrency}
                        onChange={(e) => setCustomBudgetCurrency(e.target.value)}
                        className="rounded-xl border border-white/10 bg-[#0B0C10] px-2.5 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                      >
                        {BUDGET_CURRENCIES.map((c) => (
                          <option key={c.symbol} value={c.symbol}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        id="hire-custom-budget"
                        type="text"
                        inputMode="decimal"
                        aria-label="Custom offered budget amount"
                        aria-invalid={Boolean(fieldErrors.budget) || undefined}
                        value={customBudgetAmount}
                        onChange={(e) => {
                          setCustomBudgetAmount(e.target.value);
                          if (fieldErrors.budget) {
                            setFieldErrors((prev) => ({ ...prev, budget: undefined }));
                          }
                        }}
                        placeholder="Enter amount (e.g., 2,500 or 50,000)"
                        className="flex-1 min-w-0 rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                    {fieldErrors.budget && (
                      <p className="text-[11px] text-rose-400" role="alert">
                        {fieldErrors.budget}
                      </p>
                    )}
                  </div>
                )}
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
                aria-invalid={Boolean(fieldErrors.requirements)}
                aria-describedby={fieldErrors.requirements ? "hire-req-err" : undefined}
                value={requirements}
                onChange={(e) => {
                  setRequirements(e.target.value);
                  if (fieldErrors.requirements) {
                    setFieldErrors((p) => ({ ...p, requirements: undefined }));
                  }
                }}
                placeholder="Describe your website features, IoT hardware setup, video style, or room transformation dimensions..."
                className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                  fieldErrors.requirements
                    ? "border-rose-500 focus:border-rose-400"
                    : "border-white/10 focus:border-violet-500"
                }`}
              />
              {fieldErrors.requirements && (
                <p id="hire-req-err" className="mt-1 text-[11px] text-rose-300">
                  {fieldErrors.requirements}
                </p>
              )}
            </div>

            <div className="hidden" aria-hidden="true">
              <label htmlFor="hire-org-url">Organization Website</label>
              <input
                id="hire-org-url"
                name="organizationUrl"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={organizationUrl}
                onChange={(e) => setOrganizationUrl(e.target.value)}
              />
            </div>

            <TurnstileWidget onToken={setCaptchaToken} resetSignal={captchaReset} />

            <p className="text-[11px] text-gray-400">
              By submitting this request, you agree to our{" "}
              <Link href="/privacy" className="text-violet-300 hover:underline">
                Privacy Policy
              </Link>{" "}
              and{" "}
              <Link href="/terms" className="text-violet-300 hover:underline">
                Terms of Service
              </Link>
              .
            </p>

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
