"use client";

import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Edit3, Film, Image as ImageIcon, Plus, Save, Star, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import { useToast } from "@/context/ToastContext";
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
  onManageRoles?: () => void;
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
  onManageRoles,
}: AdminPortfolioManagerProps) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PROJECT);
  const [manualMediaUrl, setManualMediaUrl] = useState("");
  const [manualMediaType, setManualMediaType] = useState<"image" | "video">("image");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState("");
  const [error, setError] = useState("");
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  function scrollToForm() {
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  useEffect(() => {
    if (!formOpen) {
      clearAll();
    }
  }, [formOpen, clearAll]);

  function openNew() {
    clearAll();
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
    clearAll();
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

  function isValidUrlInput(raw: string): boolean {
    const trimmed = raw.trim();
    if (!trimmed) return true;
    if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
    try {
      const parsed = new URL(trimmed);
      return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
      return false;
    }
  }

  function addManualMedia() {
    const trimmed = manualMediaUrl.trim();
    if (!trimmed) return;
    if (!isValidUrlInput(trimmed)) {
      setError("Please enter a valid https:// or http:// URL for the media item.");
      return;
    }
    setError("");
    setForm((prev) => ({
      ...prev,
      media: [...prev.media, { url: trimmed, type: manualMediaType }],
    }));
    setManualMediaUrl("");
  }

  function toggleMember(email: string) {
    const normalized = email.trim().toLowerCase();
    setForm((prev) => {
      const exists = prev.assignedMemberEmails.some(
        (e) => e.trim().toLowerCase() === normalized
      );
      return {
        ...prev,
        assignedMemberEmails: exists
          ? prev.assignedMemberEmails.filter(
              (e) => e.trim().toLowerCase() !== normalized
            )
          : [...prev.assignedMemberEmails, normalized],
      };
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSavedBanner("");

    try {
      const title = form.title.trim();
      const category = form.category.trim();
      const summary = form.summary.trim();
      if (!title || !category || !summary) {
        throw new Error("Project title, category, and summary are required.");
      }
      const rawLogoUrl = form.clientLogoUrl.trim();
      if (
        (rawLogoUrl && !rawLogoUrl.startsWith("blob:") && !isValidUrlInput(rawLogoUrl)) ||
        !isValidUrlInput(form.liveUrl)
      ) {
        throw new Error("Client logo and live demo URLs must be valid http(s) links.");
      }

      const pendingUrl = manualMediaUrl.trim();
      if (pendingUrl && !isValidUrlInput(pendingUrl)) {
        throw new Error("Pending manual media URL must be a valid http(s) link.");
      }

      const tags = form.tagsText
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const candidateMedia = pendingUrl
        ? [...form.media, { url: pendingUrl, type: manualMediaType }]
        : form.media;

      const uploadSession = await commitUploads([
        rawLogoUrl,
        ...candidateMedia.map((m) => m.url),
      ]);

      try {
        const resolvedLogoUrl = uploadSession.resolveUrl(rawLogoUrl);
        const clientLogoPublicId = rawLogoUrl
          ? uploadSession.getPublicId(rawLogoUrl)
          : undefined;
        const finalMedia: ProjectMediaItem[] = candidateMedia.map((m) => {
          const resolvedUrl = uploadSession.resolveUrl(m.url);
          const pid = uploadSession.getPublicId(m.url) ?? m.publicId;
          return {
            ...m,
            url: resolvedUrl,
            ...(pid ? { publicId: pid } : {}),
          };
        });

        const payload = {
          title,
          serviceId: form.serviceId,
          category,
          clientName: form.clientName.trim(),
          clientLogoUrl: resolvedLogoUrl,
          ...(clientLogoPublicId ? { clientLogoPublicId } : {}),
          summary,
          description: form.description.trim() || summary,
          tags,
          liveUrl: form.liveUrl.trim(),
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
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to save project.");

        uploadSession.commitCleanup();
        setManualMediaUrl("");
        setSavedBanner(
          `Project "${title}" saved to Firestore (all existing projects preserved).`
        );
        setFormOpen(false);
        setEditingId(null);
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(proj: ProjectItem) {
    if (!confirm(`Delete "${proj.title}" permanently from Firestore?`)) return;
    setDeletingId(proj.id);
    setError("");
    setSavedBanner("");
    try {
      const res = await authFetch(`/api/projects/${proj.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete project.");
      }
      if (editingId === proj.id) {
        setFormOpen(false);
        setEditingId(null);
      }
      setSavedBanner(`Deleted project "${proj.title}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete project.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleQuickApprove(proj: ProjectItem) {
    setApprovingId(proj.id);
    setError("");
    setSavedBanner("");
    try {
      const res = await authFetch(`/api/projects/${proj.id}`, {
        method: "PATCH",
        body: JSON.stringify({ approvalAction: "approve" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to approve project.");
      }
      setSavedBanner(`Approved "${proj.title}" and published live.`);
      toast.success(
        `Project "${proj.title}" published live`,
        undefined,
        {
          label: "Undo (Unpublish)",
          onClick: async () => {
            const revertRes = await authFetch(`/api/projects/${proj.id}`, {
              method: "PATCH",
              body: JSON.stringify({ published: false }),
            });
            const revertData = await revertRes.json().catch(() => ({}));
            if (!revertRes.ok) {
              throw new Error(revertData.error || "Unable to unpublish project.");
            }
            await onRefresh();
            toast.info("Project unpublished from public showcase");
          },
        }
      );
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to approve project.";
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
          <h2 className="font-display text-2xl font-bold text-white">
            Admin Portfolio Management
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Create, update, and publish project showcases with Cloudinary photos &
            videos, client logos, member assignments, and linked feedback.
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={openNew}
          className="w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add Project Showcase
        </Button>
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
            aria-label="Dismiss portfolio error"
            onClick={() => setError("")}
            className="text-gray-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {savedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-300 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {savedBanner}
          </span>
          <button
            type="button"
            aria-label="Dismiss portfolio notice"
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
                  label="Select Logo"
                  onQueueFiles={queueFiles}
                  onQueued={(items) => {
                    const first = items[0];
                    if (!first) return;
                    setForm((prev) => {
                      if (prev.clientLogoUrl.startsWith("blob:")) {
                        discardPreview(prev.clientLogoUrl);
                      }
                      return { ...prev, clientLogoUrl: first.previewUrl };
                    });
                  }}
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
                <p className="text-[11px] text-gray-400">
                  Preview photos or reels locally first — files only upload to Cloudinary when you click Save.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="projects"
                multiple
                label="Select Photos / Videos"
                onQueueFiles={queueFiles}
                onQueued={(items) =>
                  setForm((prev) => ({
                    ...prev,
                    media: [
                      ...prev.media,
                      ...items.map((item) => ({
                        url: item.previewUrl,
                        type: (item.resourceType === "video" ? "video" : "image") as
                          | "video"
                          | "image",
                      })),
                    ],
                  }))
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Manual media URL"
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
                    className="relative group rounded-xl border border-white/10 bg-[#06070A] overflow-hidden aspect-video flex items-center justify-center"
                  >
                    {m.type === "video" ? (
                      <div className="w-full h-full flex flex-col items-center justify-center text-violet-300 text-[11px] gap-1">
                        <Film className="w-5 h-5" />
                        Video #{idx + 1}
                      </div>
                    ) : (
                      <AutoResizeImage
                        src={m.url}
                        alt={`Media ${idx + 1}`}
                        caption={form.title || `Project media ${idx + 1}`}
                        gallery={form.media
                          .filter((item) => isImageMediaUrl(item.url, item.type))
                          .map((item, i) => ({
                            url: item.url,
                            title: form.title || "Project Preview",
                            caption: `Media ${i + 1}`,
                          }))}
                        fitMode="contain"
                        containerClassName="w-full h-full"
                        expandButtonPosition="bottom-right"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        discardPreview(m.url);
                        setForm((prev) => ({
                          ...prev,
                          media: prev.media.filter((_, i) => i !== idx),
                        }));
                      }}
                      aria-label={`Remove media ${idx + 1}`}
                      className="absolute top-1.5 right-1.5 z-20 p-1 rounded-md bg-black/75 text-rose-300 hover:text-white cursor-pointer"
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

          <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-white">
                Assign Team Members (grants access in Member Workspace)
              </label>
              {onManageRoles && (
                <button
                  type="button"
                  onClick={onManageRoles}
                  className="text-[11px] font-medium text-violet-300 hover:text-violet-200 cursor-pointer"
                >
                  Add / Manage Members →
                </button>
              )}
            </div>

            {members.length === 0 ? (
              <p className="text-xs text-gray-400">
                No active Member accounts yet. Open{" "}
                <strong className="text-white">Admin &amp; Member Lists</strong>, add an email
                with role <strong className="text-cyan-300">Member</strong>, and click{" "}
                <strong className="text-white">Save to Role Database</strong>—then they will
                appear here to assign.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const selected = form.assignedMemberEmails
                    .map((e) => e.toLowerCase())
                    .includes(m.email.toLowerCase());
                  return (
                    <button
                      key={m.email}
                      type="button"
                      onClick={() => toggleMember(m.email)}
                      className={`px-3 py-1.5 rounded-xl text-xs border transition cursor-pointer ${
                        selected
                          ? "border-cyan-500 bg-cyan-500/20 text-cyan-200"
                          : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
                      }`}
                    >
                      {m.name || m.email} ({m.email})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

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
                {editingId ? "Save Project Changes" : "Save Project"}
              </Button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {projects.length === 0 ? (
          <div className="sm:col-span-2 rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No portfolio projects yet. Click &ldquo;Add Project Showcase&rdquo; above.
          </div>
        ) : (
          projects.map((proj) => {
            const linkedCount = feedback.filter((f) => f.projectId === proj.id).length;
            const thumb = proj.media?.[0];
            const thumbBroken = Boolean(brokenThumbs[proj.id]);

            return (
              <div
                key={proj.id}
                className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-36 sm:h-44 bg-[#06070A] border-b border-white/[0.06] relative flex items-center justify-center p-1.5">
                    {thumb?.url && !thumbBroken ? (
                      thumb.type === "video" ? (
                        <video
                          src={thumb.url}
                          muted
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <AutoResizeImage
                          src={thumb.url}
                          alt={proj.title}
                          caption={proj.summary}
                          gallery={(proj.media || [])
                            .filter((m) => isImageMediaUrl(m.url, m.type))
                            .map((m, idx) => ({
                              url: m.url,
                              title: proj.title,
                              caption: m.caption || `Image ${idx + 1}`,
                            }))}
                          fitMode="contain"
                          containerClassName="w-full h-full"
                          expandButtonPosition="bottom-right"
                          onImageError={() =>
                            setBrokenThumbs((prev) => ({ ...prev, [proj.id]: true }))
                          }
                        />
                      )
                    ) : (
                      <ImageIcon className="w-6 h-6 sm:w-7 sm:h-7 text-gray-400" aria-hidden="true" />
                    )}
                    <span className="absolute left-2 top-2 sm:left-3 sm:top-3 rounded-full bg-black/75 border border-white/10 px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-violet-300 truncate max-w-[120px] sm:max-w-none">
                      {proj.category}
                    </span>
                    <div className="absolute right-2 top-2 sm:right-3 sm:top-3 flex items-center gap-1">
                      {proj.approvalStatus === "pending" && (
                        <span className="rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-500/35 px-2 py-0.5 text-[9px] sm:text-[10px] font-semibold">
                          Member Pending
                        </span>
                      )}
                      <span
                        className={`rounded-full px-1.5 sm:px-2.5 py-0.5 text-[9px] sm:text-[10px] font-semibold ${
                          proj.published
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {proj.published ? "Live" : "Hidden"}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 sm:p-4 space-y-1">
                    <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                      {proj.title}
                    </h3>
                    <p className="text-xs text-gray-400 line-clamp-2">{proj.summary}</p>
                    <div className="flex flex-wrap items-center gap-2 sm:gap-3 pt-0.5 text-[11px] text-gray-400">
                      <span>{proj.media?.length || 0} media</span>
                      <span className="text-cyan-300">
                        {proj.assignedMemberEmails?.length || 0} member
                        {(proj.assignedMemberEmails?.length || 0) === 1 ? "" : "s"}
                      </span>
                      <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                        <Star className="w-3 h-3 fill-amber-400 text-amber-400" aria-hidden="true" />
                        {linkedCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-3 py-2.5 sm:px-4 sm:py-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-gray-400 capitalize truncate">
                    {(proj.status || "completed").replaceAll("_", " ")}
                  </span>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {proj.approvalStatus === "pending" && (
                      <Button
                        variant="success"
                        size="xs"
                        loading={approvingId === proj.id}
                        disabled={approvingId === proj.id || deletingId === proj.id}
                        onClick={() => void handleQuickApprove(proj)}
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Approve Live
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => openEdit(proj)}
                    >
                      <Edit3 className="w-3 h-3" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="destructive"
                      size="xs"
                      loading={deletingId === proj.id}
                      disabled={deletingId === proj.id}
                      onClick={() => handleDelete(proj)}
                      aria-label={`Delete ${proj.title}`}
                      title={`Delete ${proj.title}`}
                    >
                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                    </Button>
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
