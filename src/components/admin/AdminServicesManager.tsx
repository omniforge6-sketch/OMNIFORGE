"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Edit3, FolderKanban, Megaphone, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { AVAILABLE_SERVICE_ICONS, ServiceIcon } from "@/components/ServiceIcon";
import { useToast } from "@/context/ToastContext";
import { isImageMediaUrl } from "@/lib/image-resize";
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

function inferMediaTypeFromUrl(
  url: string,
  fallback: "image" | "video"
): "image" | "video" {
  const clean = url.trim().toLowerCase().split("?")[0]?.split("#")[0] || "";
  if (!clean) return fallback;
  if (
    clean.includes("/video/upload/") ||
    clean.endsWith(".mp4") ||
    clean.endsWith(".webm") ||
    clean.endsWith(".mov") ||
    clean.endsWith(".m4v")
  ) {
    return "video";
  }
  return fallback;
}

export function AdminServicesManager({
  services,
  users = [],
  leads = [],
  onRefresh,
  onNotifyForService,
}: AdminServicesManagerProps) {
  const toast = useToast();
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
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>("All");
  const [newCategoryName, setNewCategoryName] = useState("");

  function scrollToForm() {
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  const servicesByCategory = useMemo(() => {
    const groups = new Map<string, { label: string; items: ServiceItem[] }>();
    for (const svc of services) {
      const label = (svc.category || "General").trim() || "General";
      const key = label.toLowerCase();
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(svc);
      } else {
        groups.set(key, { label, items: [svc] });
      }
    }
    return Array.from(groups.values()).map(
      (g) => [g.label, g.items] as [string, ServiceItem[]]
    );
  }, [services]);

  const categoryNames = useMemo(
    () => servicesByCategory.map(([label]) => label),
    [servicesByCategory]
  );

  useEffect(() => {
    if (
      selectedCategoryTab !== "All" &&
      !categoryNames.some(
        (cat) => cat.toLowerCase() === selectedCategoryTab.toLowerCase()
      )
    ) {
      setSelectedCategoryTab("All");
    }
  }, [categoryNames, selectedCategoryTab]);

  const activeClientCount = users.filter(
    (u) => (!u.role || u.role === "client") && u.email
  ).length;
  const clientsAndLeadsCount = new Set([
    ...users
      .filter((u) => (!u.role || u.role === "client") && u.email)
      .map((u) => u.email.toLowerCase()),
    ...leads.map((l) => (l.clientEmail || "").toLowerCase()).filter(Boolean),
  ]).size;

  function openNew(presetCategory?: string) {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      category:
        typeof presetCategory === "string" && presetCategory.trim()
          ? presetCategory.trim()
          : selectedCategoryTab !== "All"
            ? selectedCategoryTab
            : "",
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
      const title = form.title.trim();
      const tagline = form.tagline.trim();
      const category = (form.category || form.title).trim();
      if (!title || !tagline || !category) {
        throw new Error("Service title, category, and tagline are required.");
      }

      const mediaUrl = form.mediaUrl.trim();
      if (mediaUrl) {
        const parsed = new URL(mediaUrl.startsWith("/") ? `https://omniforge.local${mediaUrl}` : mediaUrl);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("Media URL must start with https:// or http://.");
        }
      }

      const deliverables = form.deliverablesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        title,
        category,
        tagline,
        description: form.description.trim(),
        icon: form.icon,
        bentoSpan: form.bentoSpan,
        deliverables,
        startingPrice: form.startingPrice.trim(),
        turnaround: form.turnaround.trim(),
        mediaUrl,
        mediaType: form.mediaType,
        order: Number.isFinite(form.order) ? Math.max(0, Math.trunc(form.order)) : 1,
        published: form.published,
        notifyClients: form.published && notifyClients,
        notifyAudience,
        notifyMessage: notifyMessage.trim(),
      };

      const url = editingId ? `/api/services/${editingId}` : "/api/services";
      const method = editingId ? "PATCH" : "POST";
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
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
          `Service "${title}" saved to Firestore (all existing services preserved).`
        );
      }

      setFormOpen(false);
      setEditingId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error saving service.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(svc: ServiceItem) {
    if (!confirm(`Delete "${svc.title}" permanently from Firestore?`)) return;
    setDeletingId(svc.id);
    setError("");
    setLaunchNotice("");
    try {
      const res = await authFetch(`/api/services/${svc.id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete service.");
      }
      if (editingId === svc.id) {
        setFormOpen(false);
        setEditingId(null);
      }
      setLaunchNotice(`Deleted service "${svc.title}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete service.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleQuickApprove(svc: ServiceItem) {
    setApprovingId(svc.id);
    setError("");
    setLaunchNotice("");
    try {
      const res = await authFetch(`/api/services/${svc.id}`, {
        method: "PATCH",
        body: JSON.stringify({ approvalAction: "approve" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to approve service.");
      }
      setLaunchNotice(`Approved "${svc.title}" and published live.`);
      toast.success(
        `Service "${svc.title}" is now live`,
        undefined,
        {
          label: "Undo (Unpublish)",
          onClick: async () => {
            const revertRes = await authFetch(`/api/services/${svc.id}`, {
              method: "PATCH",
              body: JSON.stringify({ published: false }),
            });
            const revertData = await revertRes.json().catch(() => ({}));
            if (!revertRes.ok) {
              throw new Error(revertData.error || "Unable to unpublish service.");
            }
            await onRefresh();
            toast.info("Service hidden from public showcase");
          },
        }
      );
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to approve service.";
      setError(msg);
      toast.error("Approval failed", msg);
    } finally {
      setApprovingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Granular Service Category Management
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Manage each service category (IoT, Web Development, Photo &amp; Video Editing,
            Room Decoration, etc.) in its own isolated subsection.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={() => openNew()}
          className="w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add New Service
        </Button>
      </div>

      {/* Separate Category Subsection Switcher + Quick Create Category */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={selectedCategoryTab === "All" ? "primary" : "secondary"}
            size="xs"
            onClick={() => setSelectedCategoryTab("All")}
          >
            All Categories ({services.length})
          </Button>
          {categoryNames.map((cat) => {
            const count = services.filter(
              (s) => (s.category || "General").toLowerCase() === cat.toLowerCase()
            ).length;
            const active =
              selectedCategoryTab.toLowerCase() === cat.toLowerCase();
            return (
              <Button
                key={cat}
                variant={active ? "primary" : "secondary"}
                size="xs"
                onClick={() => setSelectedCategoryTab(cat)}
              >
                {cat} ({count})
              </Button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/[0.06]">
          <input
            type="text"
            value={newCategoryName}
            onChange={(e) => setNewCategoryName(e.target.value)}
            placeholder="Create new category subsection (e.g. Photo Editing, 3D CAD)..."
            className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
          />
          <Button
            variant="outline"
            size="xs"
            disabled={!newCategoryName.trim()}
            onClick={() => {
              const cat = newCategoryName.trim();
              setNewCategoryName("");
              openNew(cat);
            }}
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Category Subsection
          </Button>
        </div>
      </div>

      {!formOpen && error && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          <button
            type="button"
            aria-label="Dismiss service error"
            onClick={() => setError("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {launchNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-violet-500/35 bg-violet-600/10 px-4 py-3 text-xs text-violet-200 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0" aria-hidden="true" />
            {launchNotice}
          </span>
          <button
            type="button"
            aria-label="Dismiss service notice"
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
                min={0}
                value={form.order}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setForm({ ...form, order: Number.isNaN(val) ? 0 : Math.max(0, val) });
                }}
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
                  type="text"
                  value={form.mediaUrl}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      mediaUrl: e.target.value,
                      mediaType: inferMediaTypeFromUrl(e.target.value, prev.mediaType),
                    }))
                  }
                  placeholder="https://res.cloudinary.com/..."
                  className="flex-1 min-w-[180px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <select
                  aria-label="Service showcase media type"
                  value={form.mediaType}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      mediaType: e.target.value === "video" ? "video" : "image",
                    }))
                  }
                  className="rounded-xl border border-white/10 bg-[#0B0C10] px-2.5 py-2 text-xs text-white"
                >
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                </select>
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
              {form.mediaUrl && isImageMediaUrl(form.mediaUrl, form.mediaType) && (
                <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-xs">
                  <AutoResizeImage
                    src={form.mediaUrl}
                    alt={form.title || "Service media preview"}
                    caption={form.tagline}
                    fitMode="fluid"
                    containerClassName="w-full"
                    imgClassName="max-h-36"
                    expandButtonPosition="top-right"
                  />
                </div>
              )}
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
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm({ ...form, published: checked });
                  if (!checked) setNotifyClients(false);
                }}
                className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
              />
              Published on public landing page
            </label>

            <div className="flex gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setFormOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={saving}
              >
                {!saving && <Save className="w-4 h-4" aria-hidden="true" />}
                {editingId ? "Save Service Changes" : "Save Service"}
              </Button>
            </div>
          </div>
        </form>
      )}

      {services.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
          No services in Firestore yet. Click &ldquo;Add New Service&rdquo; above.
        </div>
      ) : (
        <div className="space-y-6">
          {servicesByCategory
            .filter(
              ([cat]) =>
                selectedCategoryTab === "All" ||
                cat.toLowerCase() === selectedCategoryTab.toLowerCase()
            )
            .map(([categoryLabel, categoryServices]) => (
              <section
                key={categoryLabel}
                aria-label={`${categoryLabel} services subsection`}
                className="rounded-2xl sm:rounded-3xl border border-violet-500/20 bg-[#11131A]/70 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.07]">
                  <div className="flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-xl bg-violet-600/20 border border-violet-500/35 flex items-center justify-center text-violet-300">
                      <FolderKanban className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div>
                      <h3 className="font-display text-base sm:text-lg font-bold text-white">
                        {categoryLabel}
                      </h3>
                      <p className="text-[11px] text-gray-400">
                        {categoryServices.length} service
                        {categoryServices.length === 1 ? "" : "s"} in this category
                        subsection
                      </p>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={() => openNew(categoryLabel)}
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    Add to {categoryLabel}
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {categoryServices.map((svc) => (
                    <div
                      key={svc.id}
                      className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-3.5 sm:p-5 flex flex-col justify-between gap-3 sm:gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-violet-600/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                              <ServiceIcon name={svc.icon} className="w-4 h-4 sm:w-5 sm:h-5" />
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-display text-sm sm:text-base font-bold text-white truncate">
                                {svc.title}
                              </h4>
                              <p className="text-[11px] sm:text-xs text-violet-300 truncate">
                                #{svc.order} · {svc.bentoSpan}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {svc.approvalStatus === "pending" && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-cyan-500/15 text-cyan-200 border border-cyan-500/30">
                                Member Pending
                              </span>
                            )}
                            {svc.approvalStatus === "rejected" && (
                              <span className="rounded-full px-2 py-0.5 text-[10px] font-semibold bg-rose-500/15 text-rose-200 border border-rose-500/30">
                                Rejected
                              </span>
                            )}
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
                        </div>
                        <p className="text-xs text-gray-400 line-clamp-2">{svc.tagline}</p>
                        {svc.mediaUrl && isImageMediaUrl(svc.mediaUrl, svc.mediaType) && (
                          <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#06070A]">
                            <AutoResizeImage
                              src={svc.mediaUrl}
                              alt={svc.title}
                              caption={svc.tagline}
                              fitMode="fluid"
                              containerClassName="w-full"
                              imgClassName="max-h-36"
                              expandButtonPosition="top-right"
                            />
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 sm:pt-3 border-t border-white/[0.06]">
                        <span className="text-[11px] sm:text-xs text-gray-400 truncate">
                          {svc.startingPrice || "Custom"} ·{" "}
                          {svc.deliverables?.length || 0} deliverables
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {svc.approvalStatus === "pending" && (
                            <Button
                              variant="success"
                              size="xs"
                              loading={approvingId === svc.id}
                              disabled={approvingId === svc.id || deletingId === svc.id}
                              onClick={() => void handleQuickApprove(svc)}
                              title="Approve and publish live to website"
                            >
                              <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                              Approve Live
                            </Button>
                          )}
                          {onNotifyForService && (
                            <Button
                              variant="outline"
                              size="xs"
                              onClick={() => onNotifyForService(svc)}
                              title="Email active clients about this service"
                            >
                              <Megaphone className="w-3 h-3" aria-hidden="true" />
                              Notify
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => openEdit(svc)}
                          >
                            <Edit3 className="w-3 h-3" aria-hidden="true" />
                            Edit
                          </Button>
                          <Button
                            variant="destructive"
                            size="xs"
                            loading={deletingId === svc.id}
                            disabled={deletingId === svc.id}
                            onClick={() => handleDelete(svc)}
                            aria-label={`Delete ${svc.title}`}
                            title={`Delete ${svc.title}`}
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
        </div>
      )}
    </div>
  );
}
