"use client";

import React, { useRef, useState } from "react";
import { CheckCircle2, Edit3, Loader2, Megaphone, Plus, Save, Trash2, X } from "lucide-react";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { AVAILABLE_SERVICE_ICONS, ServiceIcon } from "@/components/ServiceIcon";
import { authFetch } from "@/lib/api-client";
import type {
  AppUser,
  BentoSpan,
  BroadcastAudience,
  LeadItem,
  ServiceItem,
} from "@/types/domain";

interface AdminServicesManagerProps {
  services: ServiceItem[];
  users?: AppUser[];
  leads?: LeadItem[];
  onRefresh: () => Promise<void>;
  onNotifyForService?: (service: ServiceItem) => void;
}

const EMPTY_FORM = {
  title: "",
  category: "",
  tagline: "",
  description: "",
  icon: "Cpu",
  bentoSpan: "standard" as BentoSpan,
  deliverablesText: "",
  startingPrice: "$1,500+",
  turnaround: "2–4 weeks",
  mediaUrl: "",
  mediaType: "image" as "image" | "video",
  order: 1,
  published: true,
};

export function AdminServicesManager({
  services,
  users = [],
  leads = [],
  onRefresh,
  onNotifyForService,
}: AdminServicesManagerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [notifyClients, setNotifyClients] = useState(false);
  const [notifyAudience, setNotifyAudience] =
    useState<BroadcastAudience>("active_clients");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [launchNotice, setLaunchNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function scrollToForm() {
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  const activeClientCount = users.filter(
    (u) => (!u.role || u.role === "client") && u.email
  ).length;
  const clientsAndLeadsCount = new Set([
    ...users
      .filter((u) => (!u.role || u.role === "client") && u.email)
      .map((u) => u.email.toLowerCase()),
    ...leads.map((l) => (l.clientEmail || "").toLowerCase()).filter(Boolean),
  ]).size;

  function openNew() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      order: services.length + 1,
    });
    setNotifyClients(false);
    setNotifyMessage("");
    setFormOpen(true);
    setError("");
    scrollToForm();
  }

  function openEdit(svc: ServiceItem) {
    setEditingId(svc.id);
    setForm({
      title: svc.title,
      category: svc.category,
      tagline: svc.tagline,
      description: svc.description,
      icon: svc.icon || "Layers",
      bentoSpan: svc.bentoSpan || "standard",
      deliverablesText: (svc.deliverables || []).join("\n"),
      startingPrice: svc.startingPrice || "",
      turnaround: svc.turnaround || "",
      mediaUrl: svc.mediaUrl || "",
      mediaType: svc.mediaType === "video" ? "video" : "image",
      order: svc.order ?? 1,
      published: svc.published !== false,
    });
    setNotifyClients(false);
    setNotifyMessage("");
    setFormOpen(true);
    setError("");
    scrollToForm();
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setLaunchNotice("");

    try {
      const deliverables = form.deliverablesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        title: form.title,
        category: form.category || form.title,
        tagline: form.tagline,
        description: form.description,
        icon: form.icon,
        bentoSpan: form.bentoSpan,
        deliverables,
        startingPrice: form.startingPrice,
        turnaround: form.turnaround,
        mediaUrl: form.mediaUrl,
        mediaType: form.mediaType,
        order: Number(form.order) || 1,
        published: form.published,
        notifyClients,
        notifyAudience,
        notifyMessage,
      };

      const url = editingId ? `/api/services/${editingId}` : "/api/services";
      const method = editingId ? "PATCH" : "POST";
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save service.");

      if (data.notificationResult?.attempted) {
        if (data.notificationResult.sentCount > 0) {
          setLaunchNotice(
            `Service saved & launch notification emailed to ${data.notificationResult.sentCount} active recipient(s)!`
          );
        } else {
          setLaunchNotice(
            `Service saved, but email notification did not send (${data.notificationResult.error || "no matching recipients yet"}).`
          );
        }
      } else {
        setLaunchNotice(
          `Service "${form.title}" saved to Firestore (all existing services preserved).`
        );
      }

      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error saving service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this service permanently from Firestore?")) return;
    const res = await authFetch(`/api/services/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">
            Dynamic Services Manager
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Create or edit services stored in Firestore. They appear automatically in
            the Bento Grid, Service Tabs, and Hire Us form.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add New Service
        </button>
      </div>

      {launchNotice && (
        <div className="rounded-2xl border border-violet-500/35 bg-violet-600/10 px-4 py-3 text-xs text-violet-200 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" />
            {launchNotice}
          </span>
          <button
            type="button"
            onClick={() => setLaunchNotice("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {formOpen && (
        <form
          ref={formRef}
          onSubmit={handleSave}
          className="rounded-2xl sm:rounded-3xl border border-violet-500/35 bg-[#11131A] p-4 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-white">
              {editingId ? "Edit Service" : "Create New Service"}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="p-1.5 rounded-lg border border-white/10 text-gray-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">Service Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., IoT & Smart Automation"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Category / Filter Label *
              </label>
              <input
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="e.g., IoT, Web Development, Video Editing"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Short Tagline (for Bento Card) *
            </label>
            <input
              type="text"
              required
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              placeholder="One crisp sentence summarizing the service..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Full Description (for Tab Explorer)
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">Icon</label>
              <select
                value={form.icon}
                onChange={(e) => setForm({ ...form, icon: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                {AVAILABLE_SERVICE_ICONS.map((iconName) => (
                  <option key={iconName} value={iconName}>
                    {iconName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Bento Size</label>
              <select
                value={form.bentoSpan}
                onChange={(e) =>
                  setForm({ ...form, bentoSpan: e.target.value as BentoSpan })
                }
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="standard">Standard (2 cols)</option>
                <option value="wide">Wide (4 cols)</option>
                <option value="tall">Tall (2 cols × 2 rows)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Starting Price</label>
              <input
                type="text"
                value={form.startingPrice}
                onChange={(e) => setForm({ ...form, startingPrice: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Display Order</label>
              <input
                type="number"
                value={form.order}
                onChange={(e) =>
                  setForm({ ...form, order: Number(e.target.value) || 1 })
                }
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">Turnaround</label>
              <input
                type="text"
                value={form.turnaround}
                onChange={(e) => setForm({ ...form, turnaround: e.target.value })}
                placeholder="e.g., 2–4 weeks"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Showcase Media URL (Cloudinary)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={form.mediaUrl}
                  onChange={(e) => setForm({ ...form, mediaUrl: e.target.value })}
                  placeholder="https://res.cloudinary.com/..."
                  className="flex-1 min-w-[180px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <CloudinaryUploadButton
                  folder="services"
                  label="Upload"
                  onUploaded={(res) =>
                    setForm((prev) => ({
                      ...prev,
                      mediaUrl: res.url,
                      mediaType:
                        res.resourceType === "video" ? "video" : "image",
                    }))
                  }
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Deliverables (one per line)
            </label>
            <textarea
              rows={3}
              value={form.deliverablesText}
              onChange={(e) => setForm({ ...form, deliverablesText: e.target.value })}
              placeholder={"Custom hardware prototype\nLive web telemetry dashboard"}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          {form.published && (
            <div className="rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-3">
              <label className="flex items-start gap-2.5 text-xs text-gray-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyClients}
                  onChange={(e) => setNotifyClients(e.target.checked)}
                  className="mt-0.5 rounded border-white/20 bg-[#11131A] text-violet-600"
                />
                <span>
                  <strong className="text-white">
                    Also notify active clients by email about this service launch
                  </strong>{" "}
                  ({activeClientCount} registered client{activeClientCount === 1 ? "" : "s"} /{" "}
                  {clientsAndLeadsCount} including leads)
                </span>
              </label>

              {notifyClients && (
                <div className="space-y-3 pt-1">
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
                      Notification Audience
                    </label>
                    <select
                      value={notifyAudience}
                      onChange={(e) =>
                        setNotifyAudience(e.target.value as BroadcastAudience)
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
                    >
                      <option value="active_clients">
                        Active Registered Clients ({activeClientCount})
                      </option>
                      <option value="clients_and_leads">
                        Active Clients + Hire-Us Leads ({clientsAndLeadsCount})
                      </option>
                      <option value="all_users">
                        All Registered Users ({users.length})
                      </option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-gray-400 mb-1">
                      Custom Launch Message (optional — leave blank to auto-generate
                      from service details)
                    </label>
                    <textarea
                      rows={2}
                      value={notifyMessage}
                      onChange={(e) => setNotifyMessage(e.target.value)}
                      placeholder="Write any custom launch announcement for your clients..."
                      className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
              <input
                type="checkbox"
                checked={form.published}
                onChange={(e) => setForm({ ...form, published: e.target.checked })}
                className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
              />
              Published on public landing page
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-white/10 text-xs text-gray-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
              >
                {saving ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="w-4 h-4" aria-hidden="true" />
                )}
                {editingId ? "Save Service Changes" : "Save Service"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-4">
        {services.length === 0 ? (
          <div className="sm:col-span-2 rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No services in Firestore yet. Click &ldquo;Add New Service&rdquo; above.
          </div>
        ) : (
          services.map((svc) => (
            <div
              key={svc.id}
              className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                      <ServiceIcon name={svc.icon} className="w-4 h-4 sm:w-5 sm:h-5" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                        {svc.title}
                      </h3>
                      <p className="text-[11px] sm:text-xs text-violet-300 truncate">
                        {svc.category} · #{svc.order} · {svc.bentoSpan}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                      svc.published
                        ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                        : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    }`}
                  >
                    {svc.published ? "Live" : "Draft"}
                  </span>
                </div>
                <p className="text-xs text-gray-400 line-clamp-2">{svc.tagline}</p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2.5 sm:pt-3 border-t border-white/[0.06]">
                <span className="text-[11px] sm:text-xs text-gray-400 truncate">
                  {svc.startingPrice || "Custom"} · {svc.deliverables?.length || 0}{" "}
                  deliverables
                </span>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
                  {onNotifyForService && (
                    <button
                      type="button"
                      onClick={() => onNotifyForService(svc)}
                      className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-violet-500/35 bg-violet-600/10 hover:bg-violet-600/20 text-[11px] sm:text-xs text-violet-200 transition cursor-pointer"
                      title="Email active clients about this service"
                    >
                      <Megaphone className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      Notify
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(svc)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10 hover:border-violet-500/40 text-[11px] sm:text-xs text-gray-200 transition cursor-pointer"
                  >
                    <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(svc.id)}
                    aria-label={`Delete ${svc.title}`}
                    title={`Delete ${svc.title}`}
                    className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-white/10 hover:border-rose-500/40 text-[11px] sm:text-xs text-rose-300 transition cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
