"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Plus, Save, Star, Trash2, X } from "lucide-react";
import { AdminSaveBar } from "@/components/admin/AdminSaveBar";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { authFetch } from "@/lib/api-client";
import type {
  ClientLogoItem,
  FeedbackItem,
  FeedbackStatus,
  ProjectItem,
  SiteSettings,
} from "@/types/domain";

interface AdminFeedbackAndSettingsProps {
  feedback: FeedbackItem[];
  projects: ProjectItem[];
  settings: SiteSettings;
  onRefresh: () => Promise<void>;
}

export function AdminFeedbackAndSettings({
  feedback,
  projects,
  settings,
  onRefresh,
}: AdminFeedbackAndSettingsProps) {
  const [fbFilter, setFbFilter] = useState<"all" | FeedbackStatus>("all");
  const [form, setForm] = useState({
    brandName: settings.brandName,
    brandLogoUrl: settings.brandLogoUrl || "/logo-mark.png",
    heroBadge: settings.heroBadge,
    heroHeadline: settings.heroHeadline,
    heroSubheadline: settings.heroSubheadline,
    heroMediaUrl: settings.heroMediaUrl || "",
    heroMediaType: settings.heroMediaType || "image",
    requireFeedbackModeration: settings.requireFeedbackModeration !== false,
    notificationEmailsText: (settings.notificationEmails || []).join(", "),
    clientLogos: settings.clientLogos || ([] as ClientLogoItem[]),
  });
  const [newLogoName, setNewLogoName] = useState("");
  const [newLogoUrl, setNewLogoUrl] = useState("");
  const [dirty, setDirty] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedBanner, setSavedBanner] = useState("");
  const [settingsError, setSettingsError] = useState("");

  useEffect(() => {
    if (dirty) return;
    setForm({
      brandName: settings.brandName,
      brandLogoUrl: settings.brandLogoUrl || "/logo-mark.png",
      heroBadge: settings.heroBadge,
      heroHeadline: settings.heroHeadline,
      heroSubheadline: settings.heroSubheadline,
      heroMediaUrl: settings.heroMediaUrl || "",
      heroMediaType: settings.heroMediaType || "image",
      requireFeedbackModeration: settings.requireFeedbackModeration !== false,
      notificationEmailsText: (settings.notificationEmails || []).join(", "),
      clientLogos: settings.clientLogos || ([] as ClientLogoItem[]),
    });
  }, [settings, dirty]);

  function updateFormFields(updater: Partial<typeof form>) {
    setForm((prev) => ({ ...prev, ...updater }));
    setDirty(true);
    setSavedBanner("");
    setSettingsError("");
  }

  async function moderateFeedback(id: string, status: FeedbackStatus) {
    const res = await authFetch(`/api/feedback/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    if (res.ok) await onRefresh();
  }

  async function relinkFeedbackProject(id: string, projectId: string) {
    const res = await authFetch(`/api/feedback/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ projectId }),
    });
    if (res.ok) await onRefresh();
  }

  async function deleteFeedback(id: string) {
    if (!confirm("Delete this client review?")) return;
    const res = await authFetch(`/api/feedback/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
  }

  function addClientLogo() {
    if (!newLogoName.trim()) return;
    setForm((prev) => ({
      ...prev,
      clientLogos: [
        ...prev.clientLogos,
        {
          id: `logo-${Date.now()}`,
          name: newLogoName.trim(),
          logoUrl: newLogoUrl.trim(),
        },
      ],
    }));
    setNewLogoName("");
    setNewLogoUrl("");
    setDirty(true);
    setSavedBanner("");
    setSettingsError("");
  }

  async function saveSettingsPayload(overrideLogos?: ClientLogoItem[]) {
    setSavingSettings(true);
    setSavedBanner("");
    setSettingsError("");
    try {
      let nextLogos = overrideLogos || form.clientLogos;
      if (!overrideLogos && newLogoName.trim()) {
        nextLogos = [
          ...nextLogos,
          {
            id: `logo-${Date.now()}`,
            name: newLogoName.trim(),
            logoUrl: newLogoUrl.trim(),
          },
        ];
        setForm((prev) => ({ ...prev, clientLogos: nextLogos }));
        setNewLogoName("");
        setNewLogoUrl("");
      }

      const notificationEmails = form.notificationEmailsText
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean);

      const res = await authFetch("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          brandName: form.brandName,
          brandLogoUrl: form.brandLogoUrl,
          heroBadge: form.heroBadge,
          heroHeadline: form.heroHeadline,
          heroSubheadline: form.heroSubheadline,
          heroMediaUrl: form.heroMediaUrl,
          heroMediaType: form.heroMediaType,
          requireFeedbackModeration: form.requireFeedbackModeration,
          notificationEmails,
          clientLogos: nextLogos,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save site settings.");
      }
      setDirty(false);
      setSavedBanner("Site settings & client logos saved to Firestore (all existing data preserved).");
      await onRefresh();
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : "Failed to save site settings."
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleAddAndSaveClientLogo() {
    if (!newLogoName.trim()) {
      setSettingsError("Please enter a Client Brand Name before saving.");
      return;
    }
    const nextLogos = [
      ...form.clientLogos,
      {
        id: `logo-${Date.now()}`,
        name: newLogoName.trim(),
        logoUrl: newLogoUrl.trim(),
      },
    ];
    setForm((prev) => ({ ...prev, clientLogos: nextLogos }));
    setNewLogoName("");
    setNewLogoUrl("");
    await saveSettingsPayload(nextLogos);
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await saveSettingsPayload();
  }

  const filteredFeedback =
    fbFilter === "all"
      ? feedback
      : feedback.filter((item) => item.status === fbFilter);

  return (
    <div className="space-y-10">
      {/* Feedback Moderation Section */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              Client Feedback Moderation
            </h2>
            <p className="text-xs sm:text-sm text-gray-400">
              Approve or reject client reviews before they go live, and link feedback
              to specific portfolio projects.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "pending", "approved", "rejected"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFbFilter(tab)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border capitalize transition cursor-pointer ${
                  fbFilter === tab
                    ? "border-violet-500 bg-violet-600/20 text-white"
                    : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        {filteredFeedback.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No reviews in this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFeedback.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-white">
                        {item.clientName}
                      </span>
                      <span className="text-xs text-gray-500 break-all">
                        ({item.clientEmail})
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.status === "approved"
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : item.status === "rejected"
                              ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-1">
                      {Array.from({ length: item.rating }).map((_, i) => (
                        <Star
                          key={i}
                          className="w-3.5 h-3.5 text-amber-400 fill-amber-400"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => moderateFeedback(item.id, "approved")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => moderateFeedback(item.id, "rejected")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-xs text-amber-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Hide
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteFeedback(item.id)}
                      aria-label={`Delete feedback from ${item.clientName}`}
                      title="Delete review"
                      className="p-1.5 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-gray-200">&ldquo;{item.comment}&rdquo;</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-gray-500">Linked Project:</span>
                  <select
                    value={item.projectId || ""}
                    onChange={(e) => relinkFeedbackProject(item.id, e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white"
                  >
                    <option value="">General Studio Collaboration</option>
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Site Content & Client Logos Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-xl font-bold text-white">
              Site Content, Hero Media & Client Logos
            </h3>
            <p className="text-xs text-gray-400 mt-1">
              Customize landing page copy, feedback moderation mode, lead email alerts,
              and client logos stored in Firestore.
            </p>
          </div>
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
          >
            {savingSettings ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Save Settings
          </button>
        </div>

        {settingsError && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {settingsError}
          </div>
        )}

        {savedBanner && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
            {savedBanner}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-300 mb-1">Brand Name</label>
            <input
              type="text"
              value={form.brandName}
              onChange={(e) => updateFormFields({ brandName: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Brand Logo URL
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={form.brandLogoUrl}
                onChange={(e) => updateFormFields({ brandLogoUrl: e.target.value })}
                className="flex-1 min-w-[140px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="logos"
                accept="image/*"
                label="Upload"
                onUploaded={(res) => updateFormFields({ brandLogoUrl: res.url })}
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Badge</label>
          <input
            type="text"
            value={form.heroBadge}
            onChange={(e) => updateFormFields({ heroBadge: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Headline</label>
          <input
            type="text"
            value={form.heroHeadline}
            onChange={(e) => updateFormFields({ heroHeadline: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Subheadline</label>
          <textarea
            rows={2}
            value={form.heroSubheadline}
            onChange={(e) => updateFormFields({ heroSubheadline: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Hero Showcase Photo/Video (Cloudinary)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={form.heroMediaUrl}
                onChange={(e) => updateFormFields({ heroMediaUrl: e.target.value })}
                placeholder="Optional custom Cloudinary hero reel..."
                className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="hero"
                label="Upload Hero Media"
                onUploaded={(res) =>
                  updateFormFields({
                    heroMediaUrl: res.url,
                    heroMediaType:
                      res.resourceType === "video" ? "video" : "image",
                  })
                }
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Extra Lead Notification Emails (comma-separated)
            </label>
            <input
              type="text"
              value={form.notificationEmailsText}
              onChange={(e) =>
                updateFormFields({ notificationEmailsText: e.target.value })
              }
              placeholder="alerts@studio.com, sales@studio.com"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2.5 text-xs text-gray-200 cursor-pointer">
          <input
            type="checkbox"
            checked={form.requireFeedbackModeration}
            onChange={(e) =>
              updateFormFields({ requireFeedbackModeration: e.target.checked })
            }
            className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
          />
          Require Admin moderation before new Client reviews go live
        </label>

        {/* Client Logos Builder */}
        <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
          <p className="text-xs font-semibold text-white">Client Logos Strip</p>
          <div className="flex flex-wrap gap-2 items-center">
            <input
              type="text"
              value={newLogoName}
              onChange={(e) => setNewLogoName(e.target.value)}
              placeholder="Client Brand Name"
              className="rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              value={newLogoUrl}
              onChange={(e) => setNewLogoUrl(e.target.value)}
              placeholder="Logo URL (optional)"
              className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
            />
            <CloudinaryUploadButton
              folder="logos"
              accept="image/*"
              label="Upload Logo"
              onUploaded={(res) => setNewLogoUrl(res.url)}
            />
            <button
              type="button"
              onClick={addClientLogo}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
            <button
              type="button"
              disabled={savingSettings}
              onClick={handleAddAndSaveClientLogo}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" aria-hidden="true" />
              Add &amp; Save
            </button>
          </div>

          {form.clientLogos.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-2">
              {form.clientLogos.map((logo) => (
                <div
                  key={logo.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#11131A] px-3 py-1.5 text-xs text-gray-200"
                >
                  {logo.logoUrl && (
                    <img
                      src={logo.logoUrl}
                      alt={logo.name}
                      className="w-4 h-4 object-contain"
                    />
                  )}
                  <span>{logo.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${logo.name}`}
                    onClick={() =>
                      updateFormFields({
                        clientLogos: form.clientLogos.filter((l) => l.id !== logo.id),
                      })
                    }
                    className="text-rose-300 hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <AdminSaveBar
          type="submit"
          dirty={dirty || Boolean(newLogoName.trim())}
          saving={savingSettings}
          buttonLabel="Save Settings"
          dirtyNote="You edited website settings—click Save Settings to update without losing old data."
          idleNote="Site content & client logos are synced with Firestore."
          savedMessage={savedBanner}
          errorMessage={settingsError}
        />
      </form>
    </div>
  );
}
