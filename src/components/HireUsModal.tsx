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

const OTHER_SERVICE_VALUE = "__other__";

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
  const [selectedService, setSelectedService] = useState("");
  const [customService, setCustomService] = useState("");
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
    service?: string;
    customService?: string;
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
      setSelectedService("");
      setCustomService("");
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

    const hasMatchingService =
      Boolean(preselectedServiceId) &&
      services.some((s) => s.id === preselectedServiceId);

    if (hasMatchingService && preselectedServiceId) {
      setSelectedService(preselectedServiceId);
      setCustomService("");
    } else if (referenceProjectTitle) {
      setSelectedService(OTHER_SERVICE_VALUE);
      setCustomService(referenceProjectTitle);
    } else if (preselectedSubject) {
      setSelectedService(OTHER_SERVICE_VALUE);
      setCustomService(preselectedSubject);
    } else if (services.length === 0) {
      setSelectedService(OTHER_SERVICE_VALUE);
      setCustomService("");
    } else {
      setSelectedService("");
      setCustomService("");
    }

    if (referenceProjectTitle) {
      setRequirements(
        `I would like a build based on: "${referenceProjectTitle}".\n`
      );
    } else if (preselectedSubject) {
      setRequirements(`I am interested in: ${preselectedSubject}\n`);
    } else {
      setRequirements("");
    }
  }, [open, preselectedServiceId, preselectedSubject, referenceProjectTitle, services]);

  if (!open) return null;

  const isOtherService =
    services.length === 0 || selectedService === OTHER_SERVICE_VALUE;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const nextFieldErrors: {
      clientName?: string;
      clientEmail?: string;
      clientPhone?: string;
      service?: string;
      customService?: string;
      requirements?: string;
    } = {};

    if (!clientName.trim() || clientName.trim().length < 2) {
      nextFieldErrors.clientName = "Enter your name (at least 2 characters).";
    }
    if (!isValidEmailAddress(clientEmail)) {
      nextFieldErrors.clientEmail =
        "Enter a valid email ID (for example, name@gmail.com).";
    }
    if (
      clientPhone.trim() &&
      !/^[+\d\s().-]{7,24}$/.test(clientPhone.trim())
    ) {
      nextFieldErrors.clientPhone =
        "Enter a valid phone or WhatsApp number (7–24 digits).";
    }
    if (!isOtherService && !selectedService) {
      nextFieldErrors.service = "Please choose a service from the dropdown.";
    }
    if (isOtherService && !customService.trim()) {
      nextFieldErrors.customService = "Tell us which service you need.";
    }
    if (!requirements.trim() || requirements.trim().length < 10) {
      nextFieldErrors.requirements =
        "Please describe what you want (at least 10 characters).";
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError("Please fill in the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      const matchedService = services.find((s) => s.id === selectedService);
      const serviceIds = !isOtherService && matchedService ? [matchedService.id] : [];
      const serviceTitles =
        !isOtherService && matchedService
          ? [matchedService.title]
          : [customService.trim()];

      if (!submitIdemKeyRef.current) {
        submitIdemKeyRef.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `lead-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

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
          serviceIds,
          serviceTitles,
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
      toast.success("Request sent", "Track updates anytime in your Client Portal.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send request.";
      setError(msg);
      toast.error("Could not send request", msg);
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetAndClose() {
    setSuccessInfo(null);
    setSelectedService("");
    setCustomService("");
    setRequirements("");
    setError("");
    setFieldErrors({});
    onClose();
  }

  return (
    <ModalDialog
      open={open}
      onClose={handleResetAndClose}
      titleId="hire-modal-title"
      closeLabel="Close request form"
      maxWidthClass="max-w-lg"
    >
      {successInfo ? (
        <div role="status" aria-live="polite" className="py-8 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-violet-400" aria-hidden="true" />
          </div>
          <h3 id="hire-modal-title" className="font-display text-2xl font-bold text-white">
            Request Received
          </h3>
          <p className="text-sm text-gray-300 max-w-md mx-auto">
            Thanks! Sign in with{" "}
            <span className="text-violet-300 font-medium">{clientEmail}</span> anytime
            to track updates in your Client Portal.
          </p>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-white/[0.03] text-xs text-gray-300">
            <Mail className="w-4 h-4 text-violet-400" aria-hidden="true" />
            {successInfo.emailSent
              ? "Our team has been notified and will reply soon."
              : "Saved in our team inbox for review."}
          </div>
          <div className="pt-2">
            <Button variant="primary" size="md" onClick={handleResetAndClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="pr-10">
            <span className="inline-flex items-center px-3 py-1 rounded-full bg-violet-600/15 border border-violet-500/30 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
              {referenceProjectTitle ? "Request to Build" : "Hire Us"}
            </span>
            <h2 id="hire-modal-title" className="mt-2 font-display text-xl sm:text-2xl font-bold text-white">
              {referenceProjectTitle
                ? `Request: ${referenceProjectTitle}`
                : "Send a Quick Request"}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-gray-400">
              Share your details and what you need. All quotes are in INR (₹).
            </p>
          </div>

          {error && (
            <div role="alert" aria-live="assertive" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="hire-client-name" className="block text-xs font-medium text-gray-300 mb-1.5">
              Name *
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
              placeholder="Your full name"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="hire-client-email" className="block text-xs font-medium text-gray-300 mb-1.5">
                Email ID *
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
                placeholder="you@gmail.com"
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
              <label htmlFor="hire-phone" className="block text-xs font-medium text-gray-300 mb-1.5">
                Contact Info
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
                placeholder="Phone / WhatsApp (+91 ...)"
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
            <label htmlFor="hire-service" className="block text-xs font-medium text-gray-300 mb-1.5">
              Service *
            </label>
            {services.length > 0 && (
              <select
                id="hire-service"
                required
                aria-invalid={Boolean(fieldErrors.service)}
                aria-describedby={fieldErrors.service ? "hire-service-err" : undefined}
                value={selectedService}
                onChange={(e) => {
                  setSelectedService(e.target.value);
                  if (fieldErrors.service || fieldErrors.customService) {
                    setFieldErrors((p) => ({
                      ...p,
                      service: undefined,
                      customService: undefined,
                    }));
                  }
                }}
                className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:outline-none ${
                  fieldErrors.service
                    ? "border-rose-500 focus:border-rose-400"
                    : "border-white/10 focus:border-violet-500"
                }`}
              >
                <option value="">Select a service...</option>
                {services.map((svc) => (
                  <option key={svc.id} value={svc.id}>
                    {svc.title}
                  </option>
                ))}
                <option value={OTHER_SERVICE_VALUE}>Other Service</option>
              </select>
            )}
            {fieldErrors.service && (
              <p id="hire-service-err" className="mt-1 text-[11px] text-rose-300">
                {fieldErrors.service}
              </p>
            )}

            {isOtherService && (
              <div className={services.length > 0 ? "mt-2.5" : ""}>
                <label htmlFor="hire-custom-service" className="sr-only">
                  Which service do you need?
                </label>
                <input
                  id="hire-custom-service"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.customService)}
                  aria-describedby={
                    fieldErrors.customService ? "hire-custom-service-err" : undefined
                  }
                  value={customService}
                  onChange={(e) => {
                    setCustomService(e.target.value);
                    if (fieldErrors.customService) {
                      setFieldErrors((p) => ({ ...p, customService: undefined }));
                    }
                  }}
                  placeholder="Write which service you need..."
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.customService
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.customService && (
                  <p id="hire-custom-service-err" className="mt-1 text-[11px] text-rose-300">
                    {fieldErrors.customService}
                  </p>
                )}
              </div>
            )}
          </div>

          <div>
            <label htmlFor="hire-requirements" className="block text-xs font-medium text-gray-300 mb-1.5">
              What do you want? (Description) *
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
              placeholder="Write in simple words what you want us to build or do..."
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
            By submitting, you agree to our{" "}
            <Link href="/privacy" className="text-violet-300 hover:underline">
              Privacy Policy
            </Link>{" "}
            and{" "}
            <Link href="/terms" className="text-violet-300 hover:underline">
              Terms of Service
            </Link>
            .
          </p>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-1">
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
              {submitting ? "Sending..." : "Submit Request"}
            </Button>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
