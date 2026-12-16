"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Loader2,
  Mail,
  Megaphone,
  Send,
  Sparkles,
  Users,
} from "lucide-react";
import { authFetch } from "@/lib/api-client";
import type {
  AppUser,
  BroadcastAudience,
  BroadcastItem,
  LeadItem,
  ServiceItem,
} from "@/types/domain";

interface AdminBroadcastManagerProps {
  users: AppUser[];
  leads: LeadItem[];
  services: ServiceItem[];
  broadcasts: BroadcastItem[];
  preselectedServiceId?: string | null;
  onClearPreselectedService?: () => void;
  onSent: (created?: BroadcastItem) => Promise<void>;
}

const DESTINATION_OPTIONS = [
  { label: "Services Matrix (/#services)", value: "/#services" },
  { label: "Service Explorer Tabs (/#service-tabs)", value: "/#service-tabs" },
  { label: "Portfolio Showcase (/#portfolio)", value: "/#portfolio" },
  { label: "Our Products 3D Catalog (/#products)", value: "/#products" },
  { label: "Client Portal & Track (/client)", value: "/client" },
  { label: "Home Page (/)", value: "/" },
];

export function AdminBroadcastManager({
  users,
  leads,
  services,
  broadcasts,
  preselectedServiceId,
  onClearPreselectedService,
  onSent,
}: AdminBroadcastManagerProps) {
  const [audience, setAudience] = useState<BroadcastAudience>("active_clients");
  const [selectedServiceId, setSelectedServiceId] = useState("");
  const [selectedEmails, setSelectedEmails] = useState<string[]>([]);
  const [subject, setSubject] = useState("");
  const [headline, setHeadline] = useState("");
  const [message, setMessage] = useState("");
  const [ctaLabel, setCtaLabel] = useState("Explore Services →");
  const [ctaPath, setCtaPath] = useState("/#services");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [showRecipientsList, setShowRecipientsList] = useState(false);

  const activeClients = useMemo(
    () =>
      users
        .filter((u) => !u.role || u.role === "client")
        .filter((u) => u.email && u.email.trim().includes("@")),
    [users]
  );

  const activeClientEmails = useMemo(
    () =>
      Array.from(
        new Set(activeClients.map((u) => u.email.trim().toLowerCase()))
      ),
    [activeClients]
  );

  const leadEmails = useMemo(
    () =>
      Array.from(
        new Set(
          leads
            .map((l) => (l.clientEmail || "").trim().toLowerCase())
            .filter((e) => e && e.includes("@"))
        )
      ),
    [leads]
  );

  const clientsAndLeadsEmails = useMemo(
    () => Array.from(new Set([...activeClientEmails, ...leadEmails])),
    [activeClientEmails, leadEmails]
  );

  const allUserEmails = useMemo(
    () =>
      Array.from(
        new Set(
          users
            .map((u) => (u.email || "").trim().toLowerCase())
            .filter((e) => e && e.includes("@"))
        )
      ),
    [users]
  );

  const targetCount = useMemo(() => {
    if (audience === "active_clients") return activeClientEmails.length;
    if (audience === "clients_and_leads") return clientsAndLeadsEmails.length;
    if (audience === "all_users") return allUserEmails.length;
    return selectedEmails.length;
  }, [
    audience,
    activeClientEmails.length,
    clientsAndLeadsEmails.length,
    allUserEmails.length,
    selectedEmails.length,
  ]);

  function applyServiceTemplate(serviceId: string) {
    setSelectedServiceId(serviceId);
    setError("");
    setSuccessMsg("");
    if (!serviceId) {
      setSubject("");
      setHeadline("");
      setMessage("");
      setCtaLabel("Explore Services →");
      setCtaPath("/#services");
      return;
    }

    const svc = services.find((s) => s.id === serviceId);
    if (!svc) return;

    const deliverablesBlock =
      svc.deliverables?.length > 0
        ? `\n\nIncluded Deliverables:\n• ${svc.deliverables.join("\n• ")}`
        : "";

    setSubject(`New Service Launched: ${svc.title}`);
    setHeadline(`Introducing ${svc.title}`);
    setMessage(
      `We're excited to announce our newest service on OmniForge: ${svc.title} (${svc.category}).\n\n${svc.tagline}\n\n${svc.description || ""}${deliverablesBlock}\n\nStarting at ${svc.startingPrice || "Custom Quote"} · Turnaround: ${svc.turnaround || "Flexible"}.`
    );
    setCtaLabel(`Explore ${svc.title} →`);
    setCtaPath("/#service-tabs");
  }

  useEffect(() => {
    if (!preselectedServiceId) return;
    const svc = services.find((s) => s.id === preselectedServiceId);
    if (svc) {
      applyServiceTemplate(svc.id);
      onClearPreselectedService?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedServiceId, services]);

  function toggleEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    setSelectedEmails((prev) =>
      prev.includes(normalized)
        ? prev.filter((item) => item !== normalized)
        : [...prev, normalized]
    );
  }

  async function handleSend(e: React.FormEvent) {
    e.preventDefault();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (!cleanSubject || !cleanMessage) {
      setError("Email subject and message body are required.");
      return;
    }

    setSending(true);
    setError("");
    setSuccessMsg("");

    try {
      const selectedService = services.find((s) => s.id === selectedServiceId);
      const res = await authFetch("/api/admin/notify", {
        method: "POST",
        body: JSON.stringify({
          subject: cleanSubject,
          headline: headline.trim() || cleanSubject,
          message: cleanMessage,
          audience,
          selectedEmails,
          serviceId: selectedService?.id || "",
          serviceTitle: selectedService?.title || "",
          ctaLabel: ctaLabel.trim() || "Explore Services →",
          ctaPath,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (data?.broadcast) {
        await onSent(data.broadcast as BroadcastItem);
      }

      if (!res.ok) {
        throw new Error(data.error || "Failed to send email notification.");
      }

      const sentCount = Number(data?.mailResult?.sentCount || 0);
      const failedCount = Number(data?.mailResult?.failedCount || 0);
      if (sentCount === 0 && data?.mailResult?.error) {
        throw new Error(data.mailResult.error);
      }

      setSuccessMsg(
        failedCount > 0
          ? `Sent to ${sentCount} client(s), with ${failedCount} failed delivery attempt(s).`
          : `Email notification sent successfully via Gmail SMTP to ${sentCount} active recipient(s)!`
      );
      if (!data?.broadcast) {
        await onSent(undefined);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send notification.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Notify Active Clients &amp; Launch Broadcasts
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            See live registered client counts from Firestore and send service launch
            announcements or custom email updates in one click.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowRecipientsList((prev) => !prev)}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-white/10 bg-[#11131A] hover:border-violet-500/40 text-xs font-medium text-gray-200 transition cursor-pointer"
        >
          <Users className="w-3.5 h-3.5 text-violet-400" />
          {showRecipientsList
            ? "Hide Live Client List"
            : `View Active Clients (${activeClientEmails.length})`}
        </button>
      </div>

      {/* Live Audience Counters */}
      <div className="grid grid-cols-3 gap-2 sm:gap-4">
        <button
          type="button"
          onClick={() => setAudience("active_clients")}
          className={`rounded-xl sm:rounded-2xl border p-2.5 sm:p-4 text-left transition cursor-pointer ${
            audience === "active_clients"
              ? "border-violet-500 bg-violet-600/15"
              : "border-white/[0.08] bg-[#11131A] hover:border-white/20"
          }`}
        >
          <p className="text-[10px] sm:text-xs text-gray-400 leading-tight">Active Clients</p>
          <p className="mt-1 sm:mt-1.5 font-display text-lg sm:text-3xl font-bold text-white tabular-nums">
            {activeClientEmails.length}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[9px] sm:text-[11px] text-violet-300 truncate">
            Live Accounts
          </p>
        </button>

        <button
          type="button"
          onClick={() => setAudience("clients_and_leads")}
          className={`rounded-xl sm:rounded-2xl border p-2.5 sm:p-4 text-left transition cursor-pointer ${
            audience === "clients_and_leads"
              ? "border-violet-500 bg-violet-600/15"
              : "border-white/[0.08] bg-[#11131A] hover:border-white/20"
          }`}
        >
          <p className="text-[10px] sm:text-xs text-gray-400 leading-tight">Clients + Leads</p>
          <p className="mt-1 sm:mt-1.5 font-display text-lg sm:text-3xl font-bold text-white tabular-nums">
            {clientsAndLeadsEmails.length}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[9px] sm:text-[11px] text-emerald-300 truncate">
            +{leadEmails.length} Leads
          </p>
        </button>

        <button
          type="button"
          onClick={() => setAudience("all_users")}
          className={`rounded-xl sm:rounded-2xl border p-2.5 sm:p-4 text-left transition cursor-pointer ${
            audience === "all_users"
              ? "border-violet-500 bg-violet-600/15"
              : "border-white/[0.08] bg-[#11131A] hover:border-white/20"
          }`}
        >
          <p className="text-[10px] sm:text-xs text-gray-400 leading-tight">All Users</p>
          <p className="mt-1 sm:mt-1.5 font-display text-lg sm:text-3xl font-bold text-white tabular-nums">
            {allUserEmails.length}
          </p>
          <p className="mt-0.5 sm:mt-1 text-[9px] sm:text-[11px] text-cyan-300 truncate">
            Clients + Team
          </p>
        </button>
      </div>

      {/* Expandable Live Client Directory */}
      {(showRecipientsList || audience === "selected") && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-white">
              Live Active Clients ({activeClients.length})
              {audience === "selected" ? ` — ${selectedEmails.length} selected` : ""}
            </p>
            {audience !== "selected" && (
              <button
                type="button"
                onClick={() => setAudience("selected")}
                className="text-xs text-violet-300 hover:text-violet-200 cursor-pointer"
              >
                Pick specific clients →
              </button>
            )}
          </div>

          {activeClients.length === 0 ? (
            <p className="text-xs text-gray-400">
              No client accounts have signed in yet. You can still include past Hire-Us
              leads using &ldquo;Clients + Hire-Us Leads&rdquo;.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto pr-1">
              {activeClients.map((client) => {
                const email = client.email.toLowerCase();
                const checked = selectedEmails.includes(email);
                return (
                  <button
                    key={client.uid || email}
                    type="button"
                    onClick={() => {
                      if (audience !== "selected") setAudience("selected");
                      toggleEmail(email);
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition cursor-pointer ${
                      audience === "selected" && checked
                        ? "border-violet-500 bg-violet-600/25 text-white"
                        : "border-white/10 bg-[#0B0C10] text-gray-300 hover:border-white/25"
                    }`}
                  >
                    <span className="font-medium truncate max-w-[140px]">
                      {client.displayName || "Client"}
                    </span>
                    <span className="text-[11px] text-gray-400 break-all">
                      {email}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Single-Form Email Notification Composer */}
      <form
        onSubmit={handleSend}
        className="rounded-2xl sm:rounded-3xl border border-violet-500/35 bg-[#11131A] p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Megaphone className="w-4 h-4 text-violet-400" />
            Compose Service Launch or Client Announcement
          </div>
          <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-mono text-violet-200">
            Target: {targetCount} recipient{targetCount === 1 ? "" : "s"}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
          >
            {error}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="broadcast-service-select" className="block text-xs text-gray-300 mb-1">
              Pre-fill from a Launched Service (Optional)
            </label>
            <select
              id="broadcast-service-select"
              value={selectedServiceId}
              onChange={(e) => applyServiceTemplate(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            >
              <option value="">Custom Message / General Announcement</option>
              {services.map((svc) => (
                <option key={svc.id} value={svc.id}>
                  {svc.title} ({svc.category})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="broadcast-audience-select" className="block text-xs text-gray-300 mb-1">
              Recipient Group
            </label>
            <select
              id="broadcast-audience-select"
              value={audience}
              onChange={(e) => {
                setAudience(e.target.value as BroadcastAudience);
                setError("");
                setSuccessMsg("");
              }}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            >
              <option value="active_clients">
                All Active Registered Clients ({activeClientEmails.length})
              </option>
              <option value="clients_and_leads">
                Active Clients + Hire-Us Leads ({clientsAndLeadsEmails.length})
              </option>
              <option value="all_users">
                All Registered Users ({allUserEmails.length})
              </option>
              <option value="selected">
                Selected Active Clients ({selectedEmails.length})
              </option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="broadcast-subject" className="block text-xs text-gray-300 mb-1">
              Email Subject *
            </label>
            <input
              id="broadcast-subject"
              type="text"
              required
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value);
                setError("");
                setSuccessMsg("");
              }}
              placeholder="e.g., New Service Launched: Smart Home IoT & Automation"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="broadcast-headline" className="block text-xs text-gray-300 mb-1">
              Email Headline (Optional)
            </label>
            <input
              id="broadcast-headline"
              type="text"
              value={headline}
              onChange={(e) => {
                setHeadline(e.target.value);
                setError("");
                setSuccessMsg("");
              }}
              placeholder="Defaults to Email Subject if left blank"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="broadcast-message" className="block text-xs text-gray-300 mb-1">
            Message to Clients (Type any announcement, launch note, or offer) *
          </label>
          <textarea
            id="broadcast-message"
            required
            rows={5}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              setError("");
              setSuccessMsg("");
            }}
            placeholder="Write anything to notify your active clients about a newly launched service, pricing update, or seasonal offer..."
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white focus:border-violet-500 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="broadcast-cta-label" className="block text-xs text-gray-300 mb-1">
              Email Button Label
            </label>
            <input
              id="broadcast-cta-label"
              type="text"
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Explore Services →"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="broadcast-cta-path" className="block text-xs text-gray-300 mb-1">
              Button Destination Section
            </label>
            <select
              id="broadcast-cta-path"
              value={ctaPath}
              onChange={(e) => setCtaPath(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            >
              {DESTINATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/[0.06]">
          <p className="text-[11px] text-gray-400 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-violet-400 shrink-0" />
            Emails are sent privately via BCC through Gmail SMTP and link directly to
            your live website.
          </p>
          <button
            type="submit"
            disabled={sending || targetCount === 0}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white shadow-[0_0_24px_rgba(124,58,237,0.45)] transition disabled:opacity-50 cursor-pointer shrink-0"
          >
            {sending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
            {sending
              ? "Sending Notifications..."
              : `Send Email to ${targetCount} Recipient${targetCount === 1 ? "" : "s"}`}
          </button>
        </div>
      </form>

      {/* Sent Broadcast History */}
      <div className="space-y-3">
        <h3 className="font-display text-base font-bold text-white flex items-center gap-2">
          <Mail className="w-4 h-4 text-violet-400" />
          Recent Email Broadcasts ({broadcasts.length})
        </h3>

        {broadcasts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No client broadcasts sent yet. Use the form above or notify clients when
            launching a new service.
          </div>
        ) : (
          <div className="space-y-3">
            {broadcasts.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-5 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-white">
                        {item.subject}
                      </h4>
                      {item.serviceTitle && (
                        <span className="rounded-full bg-violet-600/20 border border-violet-500/35 px-2.5 py-0.5 text-[10px] font-medium text-violet-200">
                          {item.serviceTitle}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-400 line-clamp-2 whitespace-pre-line">
                      {item.message}
                    </p>
                  </div>

                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase shrink-0 ${
                      item.status === "sent"
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : item.status === "partial"
                          ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                    }`}
                  >
                    {item.sentCount}/{item.recipientCount} Sent
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06] text-[11px] text-gray-400">
                  <span>
                    Audience: {item.audience.replace(/_/g, " ")} · By {item.sentBy}
                  </span>
                  <span>
                    {item.createdAt && !Number.isNaN(new Date(item.createdAt).getTime())
                      ? new Date(item.createdAt).toLocaleString()
                      : "Recently"}
                  </span>
                </div>
                {item.error && (
                  <p className="text-[11px] text-rose-300">{item.error}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
