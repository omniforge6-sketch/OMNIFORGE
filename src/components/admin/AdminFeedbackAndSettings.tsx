"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Plus, Share2, Star, Trash2, X } from "lucide-react";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { SOCIAL_PLATFORM_OPTIONS, SocialIcon } from "@/components/SocialIcon";
import { DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import { authFetch } from "@/lib/api-client";
import type {
  ClientLogoItem,
  FeedbackItem,
  FeedbackStatus,
  ProjectItem,
  SiteSettings,
  SocialLinkItem,
  SocialPlatform,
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
    socialLinks: Array.isArray(settings.socialLinks)
      ? settings.socialLinks
      : DEFAULT_SOCIAL_LINKS,
  });
  const [newLogoName, setNewLogoName] = useState("");
  const [newLogoUrl, setNewLogoUrl] = useState("");
  const [newSocialPlatform, setNewSocialPlatform] =
    useState<SocialPlatform>("instagram");
  const [newSocialLabel, setNewSocialLabel] = useState("");
  const [newSocialUrl, setNewSocialUrl] = useState("");
  const [newSocialPlaceholder, setNewSocialPlaceholder] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingSocial, setSavingSocial] = useState(false);
  const [savedBanner, setSavedBanner] = useState("");
  const [socialBanner, setSocialBanner] = useState("");
  const [socialError, setSocialError] = useState("");

  useEffect(() => {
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
      socialLinks: Array.isArray(settings.socialLinks)
        ? settings.socialLinks
        : DEFAULT_SOCIAL_LINKS,
    });
  }, [settings]);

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
  }

  function addSocialAccount() {
    const rawUrl = newSocialUrl.trim();
    if (!rawUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    const defaultLabel =
      SOCIAL_PLATFORM_OPTIONS.find((opt) => opt.value === newSocialPlatform)?.label ||
      "Social Link";
    const entry: SocialLinkItem = {
      id: `social-${Date.now()}`,
      platform: newSocialPlatform,
      label: newSocialLabel.trim() || defaultLabel,
      url: normalizedUrl,
      active: true,
      isPlaceholder: newSocialPlaceholder,
    };
    setForm((prev) => ({
      ...prev,
      socialLinks: [...prev.socialLinks, entry],
    }));
    setNewSocialLabel("");
    setNewSocialUrl("");
    setNewSocialPlaceholder(false);
    setSocialBanner("");
    setSocialError("");
  }

  function updateSocialField<K extends keyof SocialLinkItem>(
    id: string,
    key: K,
    value: SocialLinkItem[K]
  ) {
    setForm((prev) => ({
      ...prev,
      socialLinks: prev.socialLinks.map((item) =>
        item.id === id ? { ...item, [key]: value } : item
      ),
    }));
    setSocialBanner("");
    setSocialError("");
  }

  async function saveSocialLinksNow() {
    setSavingSocial(true);
    setSocialBanner("");
    setSocialError("");
    try {
      const res = await authFetch("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({ socialLinks: form.socialLinks }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save social links.");
      }
      setSocialBanner(
        "Social media accounts saved to Firestore! Changes are live on the website."
      );
      await onRefresh();
    } catch (err) {
      setSocialError(
        err instanceof Error ? err.message : "Failed to save social links."
      );
    } finally {
      setSavingSocial(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setSavedBanner("");
    try {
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
          clientLogos: form.clientLogos,
          socialLinks: form.socialLinks,
        }),
      });
      if (res.ok) {
        setSavedBanner("Site settings, social media & client logos saved to Firestore.");
        await onRefresh();
      }
    } finally {
      setSavingSettings(false);
    }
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

      {/* Dynamic Social Media Accounts Manager */}
      <div className="rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-[#11131A] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <Share2 className="w-4 h-4 text-violet-400" aria-hidden="true" />
              Social Media Accounts (Dynamic DB)
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Customize Instagram, YouTube, X (Twitter), Facebook, LinkedIn, or add extra
              accounts anytime—saved in Firestore without touching existing data.
            </p>
          </div>
          <button
            type="button"
            disabled={savingSocial}
            onClick={saveSocialLinksNow}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
          >
            {savingSocial && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Save Social Links
          </button>
        </div>

        {socialError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
          >
            {socialError}
          </div>
        )}

        {socialBanner && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300"
          >
            {socialBanner}
          </div>
        )}

        <div className="space-y-2.5">
          {form.socialLinks.map((social) => (
            <div
              key={social.id}
              className="rounded-xl border border-white/10 bg-[#0B0C10] p-3 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <div className="sm:col-span-3 flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg border border-white/10 bg-[#11131A] flex items-center justify-center text-violet-300 shrink-0">
                    <SocialIcon platform={social.platform} className="w-4 h-4" />
                  </span>
                  <select
                    aria-label="Social platform"
                    value={social.platform}
                    onChange={(e) =>
                      updateSocialField(
                        social.id,
                        "platform",
                        e.target.value as SocialPlatform
                      )
                    }
                    className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-1.5 text-xs text-white"
                  >
                    {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-3">
                  <input
                    type="text"
                    aria-label="Social display label"
                    value={social.label}
                    onChange={(e) =>
                      updateSocialField(social.id, "label", e.target.value)
                    }
                    placeholder="Display Name (e.g. Instagram)"
                    className="w-full rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="sm:col-span-6 flex items-center gap-2">
                  <input
                    type="url"
                    aria-label="Social URL"
                    value={social.url}
                    onChange={(e) =>
                      updateSocialField(social.id, "url", e.target.value)
                    }
                    placeholder="https://..."
                    className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    aria-label={`Remove ${social.label}`}
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        socialLinks: prev.socialLinks.filter(
                          (item) => item.id !== social.id
                        ),
                      }))
                    }
                    className="p-1.5 rounded-lg border border-white/10 hover:border-rose-500/40 text-rose-300 transition cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-gray-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={social.active !== false}
                    onChange={(e) =>
                      updateSocialField(social.id, "active", e.target.checked)
                    }
                    className="rounded border-white/20 bg-[#11131A] text-violet-600"
                  />
                  Show on website
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(social.isPlaceholder)}
                    onChange={(e) =>
                      updateSocialField(
                        social.id,
                        "isPlaceholder",
                        e.target.checked
                      )
                    }
                    className="rounded border-white/20 bg-[#11131A] text-violet-600"
                  />
                  Dummy / Coming Soon link
                </label>
              </div>
            </div>
          ))}
        </div>

        {/* Add Any Additional Social Account */}
        <div className="rounded-xl border border-dashed border-white/15 bg-[#0B0C10]/70 p-3 space-y-2.5">
          <p className="text-xs font-semibold text-white">
            Add Another Social Media Account (Instagram #2, Threads, Portfolio, etc.)
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <select
              aria-label="New social platform"
              value={newSocialPlatform}
              onChange={(e) =>
                setNewSocialPlatform(e.target.value as SocialPlatform)
              }
              className="sm:col-span-3 rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-2 text-xs text-white"
            >
              {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={newSocialLabel}
              onChange={(e) => setNewSocialLabel(e.target.value)}
              placeholder="Label (e.g. Instagram Studio)"
              className="sm:col-span-3 rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-2 text-xs text-white"
            />
            <input
              type="url"
              value={newSocialUrl}
              onChange={(e) => setNewSocialUrl(e.target.value)}
              placeholder="https://www.instagram.com/..."
              className="sm:col-span-4 rounded-lg border border-white/10 bg-[#11131A] px-2.5 py-2 text-xs text-white"
            />
            <button
              type="button"
              onClick={addSocialAccount}
              className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add
            </button>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] text-gray-300 cursor-pointer">
            <input
              type="checkbox"
              checked={newSocialPlaceholder}
              onChange={(e) => setNewSocialPlaceholder(e.target.checked)}
              className="rounded border-white/20 bg-[#11131A] text-violet-600"
            />
            Mark new link as Dummy / Coming Soon
          </label>
        </div>
      </div>

      {/* Site Content & Client Logos Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-6 space-y-5"
      >
        <div>
          <h3 className="font-display text-xl font-bold text-white">
            Site Content, Hero Media & Client Logos
          </h3>
          <p className="text-xs text-gray-400 mt-1">
            Customize landing page copy, feedback moderation mode, lead email alerts,
            and client logos stored in Firestore.
          </p>
        </div>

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
              onChange={(e) => setForm({ ...form, brandName: e.target.value })}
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
                onChange={(e) => setForm({ ...form, brandLogoUrl: e.target.value })}
                className="flex-1 min-w-[140px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="logos"
                accept="image/*"
                label="Upload"
                onUploaded={(res) =>
                  setForm((prev) => ({ ...prev, brandLogoUrl: res.url }))
                }
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Badge</label>
          <input
            type="text"
            value={form.heroBadge}
            onChange={(e) => setForm({ ...form, heroBadge: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Headline</label>
          <input
            type="text"
            value={form.heroHeadline}
            onChange={(e) => setForm({ ...form, heroHeadline: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label className="block text-xs text-gray-300 mb-1">Hero Subheadline</label>
          <textarea
            rows={2}
            value={form.heroSubheadline}
            onChange={(e) => setForm({ ...form, heroSubheadline: e.target.value })}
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
                onChange={(e) => setForm({ ...form, heroMediaUrl: e.target.value })}
                placeholder="Optional custom Cloudinary hero reel..."
                className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="hero"
                label="Upload Hero Media"
                onUploaded={(res) =>
                  setForm((prev) => ({
                    ...prev,
                    heroMediaUrl: res.url,
                    heroMediaType:
                      res.resourceType === "video" ? "video" : "image",
                  }))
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
                setForm({ ...form, notificationEmailsText: e.target.value })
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
              setForm({ ...form, requireFeedbackModeration: e.target.checked })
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
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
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
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        clientLogos: prev.clientLogos.filter((l) => l.id !== logo.id),
                      }))
                    }
                    className="text-rose-300 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50"
          >
            {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
            Save Settings
          </button>
        </div>
      </form>
    </div>
  );
}
