"use client";

import React, { useRef, useState } from "react";
import { CheckCircle2, Edit3, Film, Image as ImageIcon, Loader2, Plus, Save, Star, Trash2, X } from "lucide-react";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { authFetch } from "@/lib/api-client";
import type {
  FeedbackItem,
  ProjectItem,
  ProjectMediaItem,
  ProjectStatus,
  RoleAssignment,
  ServiceItem,
} from "@/types/domain";

interface AdminPortfolioManagerProps {
  projects: ProjectItem[];
  services: ServiceItem[];
  feedback: FeedbackItem[];
  members: RoleAssignment[];
  onRefresh: () => Promise<void>;
}

const EMPTY_PROJECT = {
  title: "",
  serviceId: "",
  category: "",
  clientName: "",
  clientLogoUrl: "",
  summary: "",
  description: "",
  tagsText: "",
  liveUrl: "",
  status: "completed" as ProjectStatus,
  featured: false,
  published: true,
  media: [] as ProjectMediaItem[],
  assignedMemberEmails: [] as string[],
};

export function AdminPortfolioManager({
  projects,
  services,
  feedback,
  members,
  onRefresh,
}: AdminPortfolioManagerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PROJECT);
  const [manualMediaUrl, setManualMediaUrl] = useState("");
  const [manualMediaType, setManualMediaType] = useState<"image" | "video">("image");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState("");
  const [error, setError] = useState("");

  function scrollToForm() {
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  function openNew() {
    setEditingId(null);
    setForm({
      ...EMPTY_PROJECT,
      serviceId: services[0]?.id || "",
      category: services[0]?.category || "Web Development",
    });
    setManualMediaUrl("");
    setFormOpen(true);
    setError("");
    setSavedBanner("");
    scrollToForm();
  }

  function openEdit(proj: ProjectItem) {
    setEditingId(proj.id);
    setForm({
      title: proj.title,
      serviceId: proj.serviceId || "",
      category: proj.category,
      clientName: proj.clientName || "",
      clientLogoUrl: proj.clientLogoUrl || "",
      summary: proj.summary,
      description: proj.description || "",
      tagsText: (proj.tags || []).join(", "),
      liveUrl: proj.liveUrl || "",
      status: proj.status || "completed",
      featured: Boolean(proj.featured),
      published: proj.published !== false,
      media: proj.media || [],
      assignedMemberEmails: proj.assignedMemberEmails || [],
    });
    setManualMediaUrl("");
    setFormOpen(true);
    setError("");
    setSavedBanner("");
    scrollToForm();
  }

  function addManualMedia() {
    if (!manualMediaUrl.trim()) return;
    setForm((prev) => ({
      ...prev,
      media: [
        ...prev.media,
        { url: manualMediaUrl.trim(), type: manualMediaType },
      ],
    }));
    setManualMediaUrl("");
  }

  function toggleMember(email: string) {
    setForm((prev) => {
      const exists = prev.assignedMemberEmails.includes(email);
      return {
        ...prev,
        assignedMemberEmails: exists
          ? prev.assignedMemberEmails.filter((e) => e !== email)
          : [...prev.assignedMemberEmails, email],
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSavedBanner("");

    try {
      const tags = form.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const finalMedia = manualMediaUrl.trim()
        ? [...form.media, { url: manualMediaUrl.trim(), type: manualMediaType }]
        : form.media;

      const payload = {
        title: form.title,
        serviceId: form.serviceId,
        category: form.category,
        clientName: form.clientName,
        clientLogoUrl: form.clientLogoUrl,
        summary: form.summary,
        description: form.description || form.summary,
        tags,
        liveUrl: form.liveUrl,
        status: form.status,
        featured: form.featured,
        published: form.published,
        media: finalMedia,
        assignedMemberEmails: form.assignedMemberEmails,
      };

      const url = editingId ? `/api/projects/${editingId}` : "/api/projects";
      const method = editingId ? "PATCH" : "POST";
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save project.");

      setManualMediaUrl("");
      setSavedBanner(
        `Project "${form.title}" saved to Firestore (all existing projects preserved).`
      );
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this project showcase permanently?")) return;
    const res = await authFetch(`/api/projects/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-white">
            Admin Portfolio Management
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Create, update, and publish project showcases with Cloudinary photos &
            videos, client logos, member assignments, and linked feedback.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Project Showcase
        </button>
      </div>

      {savedBanner && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {savedBanner}
          </span>
          <button
            type="button"
            onClick={() => setSavedBanner("")}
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
          className="rounded-2xl sm:rounded-3xl border border-violet-500/35 bg-[#11131A] p-4 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-white">
              {editingId ? "Edit Project Showcase" : "New Project Showcase"}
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs text-gray-300 mb-1">Project Title *</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g., Smart Studio Lighting & Telemetry"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as ProjectStatus })
                }
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="planning">Planning</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Linked Service (Optional)
              </label>
              <select
                value={form.serviceId}
                onChange={(e) => {
                  const svc = services.find((s) => s.id === e.target.value);
                  setForm({
                    ...form,
                    serviceId: e.target.value,
                    category: svc ? svc.category : form.category,
                  });
                }}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="">Custom Category</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.category})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Category *</label>
              <input
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                placeholder="IoT / Web Development / Video Editing / Room Decoration"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">Client Name</label>
              <input
                type="text"
                value={form.clientName}
                onChange={(e) => setForm({ ...form, clientName: e.target.value })}
                placeholder="e.g., Aether Living"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Client Logo (Cloudinary)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="url"
                  value={form.clientLogoUrl}
                  onChange={(e) => setForm({ ...form, clientLogoUrl: e.target.value })}
                  placeholder="https://res.cloudinary.com/..."
                  className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <CloudinaryUploadButton
                  folder="logos"
                  accept="image/*"
                  label="Upload Logo"
                  onUploaded={(res) =>
                    setForm((prev) => ({ ...prev, clientLogoUrl: res.url }))
                  }
                />
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">Summary *</label>
            <input
              type="text"
              required
              value={form.summary}
              onChange={(e) => setForm({ ...form, summary: e.target.value })}
              placeholder="Concise one-line overview for the portfolio card..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Full Case Study Description
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Media Gallery Uploader */}
          <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">
                  Photos & Videos (Cloudinary)
                </p>
                <p className="text-[11px] text-gray-500">
                  Upload images or MP4/WebM reels directly to Cloudinary or paste URLs.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="projects"
                label="Upload Photo / Video"
                onUploaded={(res) =>
                  setForm((prev) => ({
                    ...prev,
                    media: [
                      ...prev.media,
                      {
                        url: res.url,
                        publicId: res.publicId,
                        type: res.resourceType === "video" ? "video" : "image",
                      },
                    ],
                  }))
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={manualMediaUrl}
                onChange={(e) => setManualMediaUrl(e.target.value)}
                placeholder="Or paste existing Cloudinary image/video URL..."
                className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <select
                value={manualMediaType}
                onChange={(e) =>
                  setManualMediaType(e.target.value as "image" | "video")
                }
                className="rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
              >
                <option value="image">Photo</option>
                <option value="video">Video</option>
              </select>
              <button
                type="button"
                onClick={addManualMedia}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-gray-200 hover:bg-white/5"
              >
                Add URL
              </button>
            </div>

            {form.media.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                {form.media.map((m, idx) => (
                  <div
                    key={`${m.url}-${idx}`}
                    className="relative group rounded-xl border border-white/10 bg-[#11131A] overflow-hidden aspect-video"
                  >
                    {m.type === "video" ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-violet-300 text-[11px] gap-1">
                        <Film className="w-5 h-5" />
                        Video #{idx + 1}
                      </div>
                    ) : (
                      <img
                        src={m.url}
                        alt={`Media ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          media: prev.media.filter((_, i) => i !== idx),
                        }))
                      }
                      className="absolute top-1.5 right-1.5 p-1 rounded-md bg-black/75 text-rose-300 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={form.tagsText}
                onChange={(e) => setForm({ ...form, tagsText: e.target.value })}
                placeholder="Next.js, ESP32, Color Grading"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Live Demo URL</label>
              <input
                type="url"
                value={form.liveUrl}
                onChange={(e) => setForm({ ...form, liveUrl: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>

          {members.length > 0 && (
            <div>
              <label className="block text-xs text-gray-300 mb-2">
                Assign Team Members (grants access in Member Area)
              </label>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const selected = form.assignedMemberEmails.includes(m.email);
                  return (
                    <button
                      key={m.email}
                      type="button"
                      onClick={() => toggleMember(m.email)}
                      className={`px-3 py-1.5 rounded-xl text-xs border transition ${
                        selected
                          ? "border-violet-500 bg-violet-600/25 text-white"
                          : "border-white/10 bg-[#0B0C10] text-gray-400 hover:text-white"
                      }`}
                    >
                      {m.name || m.email} ({m.email})
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.published}
                  onChange={(e) => setForm({ ...form, published: e.target.checked })}
                  className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                />
                Published publicly
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                />
                Feature in Hero Spotlight
              </label>
            </div>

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
                {editingId ? "Save Project Changes" : "Save Project"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 md:grid-cols-2 gap-2.5 sm:gap-4">
        {projects.length === 0 ? (
          <div className="col-span-2 rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No portfolio projects yet. Click &ldquo;Add Project Showcase&rdquo; above.
          </div>
        ) : (
          projects.map((proj) => {
            const linkedCount = feedback.filter((f) => f.projectId === proj.id).length;
            const thumb = proj.media?.[0];

            return (
              <div
                key={proj.id}
                className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-24 sm:h-36 bg-[#0B0C10] border-b border-white/[0.06] relative flex items-center justify-center">
                    {thumb?.url ? (
                      thumb.type === "video" ? (
                        <video
                          src={thumb.url}
                          muted
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <img
                          src={thumb.url}
                          alt={proj.title}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <ImageIcon className="w-6 h-6 sm:w-7 sm:h-7 text-gray-600" aria-hidden="true" />
                    )}
                    <span className="absolute left-2 top-2 sm:left-3 sm:top-3 rounded-full bg-black/75 border border-white/10 px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-violet-300 truncate max-w-[85px] sm:max-w-none">
                      {proj.category}
                    </span>
                    <span
                      className={`absolute right-2 top-2 sm:right-3 sm:top-3 rounded-full px-1.5 sm:px-2.5 py-0.5 text-[9px] sm:text-[10px] font-semibold ${
                        proj.published
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                      }`}
                    >
                      {proj.published ? "Live" : "Hidden"}
                    </span>
                  </div>

                  <div className="p-2.5 sm:p-4 space-y-1">
                    <h3 className="font-display text-xs sm:text-base font-bold text-white truncate">
                      {proj.title}
                    </h3>
                    <p className="text-[10px] sm:text-xs text-gray-400 line-clamp-2">{proj.summary}</p>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-0.5 text-[10px] sm:text-[11px] text-gray-400">
                      <span>{proj.media?.length || 0} media</span>
                      <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                        {linkedCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-2 sm:px-4 sm:py-3 border-t border-white/[0.06] flex items-center justify-between gap-1">
                  <span className="text-[10px] sm:text-[11px] text-gray-400 capitalize truncate">
                    {proj.status.replace("_", " ")}
                  </span>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(proj)}
                      className="inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10 hover:border-violet-500/40 text-[11px] sm:text-xs text-gray-200 transition cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(proj.id)}
                      aria-label={`Delete ${proj.title}`}
                      title={`Delete ${proj.title}`}
                      className="inline-flex items-center gap-1 px-2 py-1 sm:px-2.5 sm:py-1.5 rounded-lg border border-white/10 hover:border-rose-500/40 text-[11px] sm:text-xs text-rose-300 transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
