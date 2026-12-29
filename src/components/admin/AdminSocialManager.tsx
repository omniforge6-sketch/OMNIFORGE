"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Eye,
  ExternalLink,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Share2,
  Trash2,
  X,
} from "lucide-react";
import { AdminSaveBar } from "@/components/admin/AdminSaveBar";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { SOCIAL_PLATFORM_OPTIONS, SocialIcon } from "@/components/SocialIcon";
import { authFetch } from "@/lib/api-client";
import { DEFAULT_SOCIAL_LINKS } from "@/lib/constants";
import { usePendingUploads } from "@/lib/pending-uploads";
import type { SiteSettings, SocialLinkItem, SocialPlatform } from "@/types/domain";

interface AdminSocialManagerProps {
  settings: SiteSettings;
  onRefresh: () => Promise<void>;
}

function normalizeSocialUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return "";
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.includes(".")
    ) {
      return parsed.toString();
    }
  } catch {
    return "";
  }
  return "";
}

function isValidOptionalIconUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("blob:")) return true;
  if (trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Dedicated Admin Panel category for managing customizable website social media accounts,
 * custom icons, visibility flags, ordering, and section title in Firestore.
 */
export function AdminSocialManager({
  settings,
  onRefresh,
}: AdminSocialManagerProps) {
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();
  const [sectionTitle, setSectionTitle] = useState(
    settings.socialSectionTitle || ""
  );
  const [links, setLinks] = useState<SocialLinkItem[]>(
    Array.isArray(settings.socialLinks) ? settings.socialLinks : DEFAULT_SOCIAL_LINKS
  );
  const [dirty, setDirty] = useState(false);
  const [editedIds, setEditedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");

  // New social account draft state
  const [newPlatform, setNewPlatform] = useState<SocialPlatform>("instagram");
  const [newLabel, setNewLabel] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newCustomIconUrl, setNewCustomIconUrl] = useState("");
  const [newPlaceholder, setNewPlaceholder] = useState(false);

  useEffect(() => {
    if (dirty) return;
    setSectionTitle(settings.socialSectionTitle || "");
    setLinks(
      Array.isArray(settings.socialLinks) ? settings.socialLinks : DEFAULT_SOCIAL_LINKS
    );
    setEditedIds([]);
  }, [settings, dirty]);

  function markEdited(id?: string) {
    setDirty(true);
    if (id) {
      setEditedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
    }
    setBanner("");
    setError("");
  }

  function updateField<K extends keyof SocialLinkItem>(
    id: string,
    key: K,
    value: SocialLinkItem[K]
  ) {
    setLinks((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [key]: value } : item))
    );
    markEdited(id);
  }

  function moveLink(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= links.length) return;
    setLinks((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
    markEdited();
  }

  function removeLink(id: string) {
    const existing = links.find((item) => item.id === id);
    if (existing?.customIconUrl?.startsWith("blob:")) {
      discardPreview(existing.customIconUrl);
    }
    setLinks((prev) => prev.filter((item) => item.id !== id));
    markEdited();
  }

  function buildDraftEntry(): SocialLinkItem | null {
    const url = normalizeSocialUrlInput(newUrl);
    if (!url) return null;

    const defaultLabel =
      SOCIAL_PLATFORM_OPTIONS.find((opt) => opt.value === newPlatform)?.label ||
      "Custom Channel";

    return {
      id: `social-${Date.now()}`,
      platform: newPlatform,
      label: newLabel.trim() || defaultLabel,
      url,
      ...(newCustomIconUrl.trim() ? { customIconUrl: newCustomIconUrl.trim() } : {}),
      active: true,
      isPlaceholder: newPlaceholder,
    };
  }

  function clearDraftInputs() {
    if (newCustomIconUrl.startsWith("blob:")) {
      discardPreview(newCustomIconUrl);
    }
    setNewLabel("");
    setNewUrl("");
    setNewCustomIconUrl("");
    setNewPlaceholder(false);
  }

  function addSocialAccount(e: React.FormEvent) {
    e.preventDefault();
    const entry = buildDraftEntry();
    if (!entry) {
      setError("Please enter a valid profile or channel URL (e.g. https://instagram.com/handle).");
      return;
    }
    if (!isValidOptionalIconUrl(newCustomIconUrl)) {
      setError("Custom icon URL must be an https://, http://, or local /path.");
      return;
    }

    setLinks((prev) => [...prev, entry]);
    clearDraftInputs();
    markEdited(entry.id);
  }

  async function addAndSaveSocialAccount() {
    const entry = buildDraftEntry();
    if (!entry) {
      setError("Please enter a valid profile or channel URL before saving.");
      return;
    }
    if (!isValidOptionalIconUrl(newCustomIconUrl)) {
      setError("Custom icon URL must be an https://, http://, or local /path.");
      return;
    }
    const nextLinks = [...links, entry];
    await persistChanges(nextLinks, true);
  }

  function restoreMissingDefaults() {
    const existingIds = new Set(links.map((item) => item.id));
    const existingPlatforms = new Set(links.map((item) => item.platform));
    const missing = DEFAULT_SOCIAL_LINKS.filter(
      (def) => !existingIds.has(def.id) && !existingPlatforms.has(def.platform)
    );
    if (missing.length === 0) return;
    setLinks((prev) => [...prev, ...missing]);
    markEdited();
  }

  async function persistChanges(
    overrideLinks?: SocialLinkItem[],
    clearDraftAfterSave = false
  ) {
    setSaving(true);
    setBanner("");
    setError("");
    try {
      let baseLinks = overrideLinks || links;
      let shouldCommitOverride = Boolean(overrideLinks && clearDraftAfterSave);

      if (!overrideLinks && newUrl.trim()) {
        const pendingEntry = buildDraftEntry();
        if (!pendingEntry) {
          throw new Error(
            "Please enter a valid profile or channel URL in the Add form."
          );
        }
        if (!isValidOptionalIconUrl(newCustomIconUrl)) {
          throw new Error("Custom icon URL must be an https://, http://, or local /path.");
        }
        baseLinks = [...baseLinks, pendingEntry];
        shouldCommitOverride = true;
      }

      const sanitizedLinks = baseLinks.map((item) => ({
        ...item,
        url: normalizeSocialUrlInput(item.url),
      }));
      const invalidItem = sanitizedLinks.find((item) => !item.url);
      if (invalidItem) {
        throw new Error(
          `Please provide a valid http(s) URL for "${invalidItem.label || invalidItem.platform}".`
        );
      }
      const invalidIcon = sanitizedLinks.find(
        (item) => item.customIconUrl && !isValidOptionalIconUrl(item.customIconUrl)
      );
      if (invalidIcon) {
        throw new Error(
          `Custom icon URL for "${invalidIcon.label || invalidIcon.platform}" must be an http(s) URL.`
        );
      }

      const uploadSession = await commitUploads(
        sanitizedLinks.map((item) => item.customIconUrl)
      );

      try {
        const finalLinks = sanitizedLinks.map((item) => {
          if (!item.customIconUrl) return item;
          const resolvedUrl = uploadSession.resolveUrl(item.customIconUrl);
          const pid =
            uploadSession.getPublicId(item.customIconUrl) ?? item.customIconPublicId;
          return {
            ...item,
            customIconUrl: resolvedUrl,
            ...(pid ? { customIconPublicId: pid } : {}),
          };
        });

        const res = await authFetch("/api/admin/settings", {
          method: "PATCH",
          body: JSON.stringify({
            socialSectionTitle: sectionTitle.trim(),
            socialLinks: finalLinks,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to save social channels.");
        }

        uploadSession.commitCleanup();
        clearAll();
        setLinks(finalLinks);
        if (shouldCommitOverride) {
          clearDraftInputs();
        }
        setDirty(false);
        setEditedIds([]);
        setBanner(
          `Saved ${finalLinks.length} social channel(s) to Firestore (all existing data preserved).`
        );
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save social channels."
      );
    } finally {
      setSaving(false);
    }
  }

  const hasDraftInput = Boolean(newUrl.trim());
  const hasUnsaved = dirty || hasDraftInput;
  const visibleLinks = links.filter((item) => item.active !== false && item.url.trim());
  const liveCount = links.filter(
    (item) => item.active !== false && !item.isPlaceholder
  ).length;
  const dummyCount = links.filter((item) => Boolean(item.isPlaceholder)).length;
  const resolvedHeading =
    sectionTitle.trim() || `Follow ${settings.brandName || "OMNIFORGE"} · Official Channels`;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl sm:rounded-3xl border border-violet-500/30 bg-[#11131A] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xl sm:text-2xl font-bold text-white flex items-center gap-2">
                <Share2 className="w-5 h-5 text-violet-400" aria-hidden="true" />
                Social Media &amp; Custom Channels
              </h2>
              {hasUnsaved && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-semibold text-amber-200">
                  Unsaved Changes
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Manage official platforms, add extra accounts (e.g. a second Instagram or
              custom channel), upload custom logos, and reorder live links.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={restoreMissingDefaults}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-white/10 bg-[#0B0C10] hover:border-white/25 text-xs font-medium text-gray-300 hover:text-white transition cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Restore Missing Defaults
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => persistChanges()}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              )}
              Save Social Channels
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {[
            { label: "Total Channels", value: links.length, tone: "text-white" },
            { label: "Shown on Site", value: visibleLinks.length, tone: "text-violet-300" },
            { label: "Live Accounts", value: liveCount, tone: "text-emerald-300" },
            { label: "Dummy / Soon", value: dummyCount, tone: "text-amber-300" },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-white/[0.08] bg-[#0B0C10] px-3 py-2.5"
            >
              <p className="text-[11px] text-gray-400">{stat.label}</p>
              <p
                className={`mt-0.5 font-display text-lg sm:text-xl font-bold tabular-nums ${stat.tone}`}
              >
                {stat.value}
              </p>
            </div>
          ))}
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

        {banner && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300"
          >
            {banner}
          </div>
        )}
      </div>

      {/* Live Website Strip Customization & Preview */}
      <div className="rounded-2xl sm:rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
          <div className="lg:col-span-5 space-y-1.5">
            <label
              htmlFor="social-section-heading"
              className="block text-xs font-medium text-gray-300"
            >
              Custom Website Section Heading (Optional)
            </label>
            <input
              id="social-section-heading"
              type="text"
              value={sectionTitle}
              onChange={(e) => {
                setSectionTitle(e.target.value);
                markEdited();
              }}
              placeholder={`Follow ${settings.brandName || "OMNIFORGE"} · Official Channels`}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs sm:text-sm text-white"
            />
          </div>

          <div className="lg:col-span-7 rounded-xl border border-white/[0.07] bg-[#0B0C10] p-3 space-y-2">
            <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-gray-400">
              <Eye className="w-3 h-3 text-violet-400" aria-hidden="true" />
              Live Footer Preview · {resolvedHeading}
            </div>
            {visibleLinks.length === 0 ? (
              <p className="text-xs text-gray-400">
                No visible channels yet—enable at least one account below.
              </p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {visibleLinks.map((social) => {
                  const previewHref = normalizeSocialUrlInput(social.url);
                  if (!previewHref) return null;
                  return (
                  <a
                    key={social.id}
                    href={previewHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#11131A] hover:border-violet-500/50 text-[11px] font-medium text-gray-200 transition"
                  >
                    <SocialIcon
                      platform={social.platform}
                      customIconUrl={social.customIconUrl}
                      alt={social.label}
                      className="w-3.5 h-3.5 text-violet-400 shrink-0"
                    />
                    <span>{social.label || social.platform}</span>
                    {social.isPlaceholder && (
                      <span className="rounded bg-white/[0.06] px-1 text-[9px] font-mono text-gray-400">
                        Soon
                      </span>
                    )}
                    <ExternalLink className="w-2.5 h-2.5 text-gray-400" aria-hidden="true" />
                  </a>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add Custom / Additional Account Builder */}
      <form
        onSubmit={addSocialAccount}
        className="rounded-2xl sm:rounded-3xl border border-dashed border-violet-500/35 bg-[#11131A] p-4 sm:p-6 space-y-3"
      >
        <div>
          <h3 className="font-display text-base sm:text-lg font-bold text-white">
            Add Custom or Extra Social Media Account
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Add another Instagram, WhatsApp, Telegram, or choose &ldquo;Custom /
            Other&rdquo; with an optional custom logo icon.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
          <div className="sm:col-span-3">
            <label htmlFor="new-social-platform" className="block text-[11px] text-gray-400 mb-1">
              Platform
            </label>
            <select
              id="new-social-platform"
              aria-label="New social platform"
              value={newPlatform}
              onChange={(e) => setNewPlatform(e.target.value as SocialPlatform)}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
            >
              {SOCIAL_PLATFORM_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="new-social-label" className="block text-[11px] text-gray-400 mb-1">
              Display Label
            </label>
            <input
              id="new-social-label"
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="e.g. Instagram Studio"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="sm:col-span-6">
            <label htmlFor="new-social-url" className="block text-[11px] text-gray-400 mb-1">
              Profile / Channel URL
            </label>
            <input
              id="new-social-url"
              type="text"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://www.instagram.com/yourhandle/"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-7">
            <label htmlFor="new-social-icon-url" className="block text-[11px] text-gray-400 mb-1">
              Custom Icon Image URL (Optional — overrides default SVG logo)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="new-social-icon-url"
                type="text"
                value={newCustomIconUrl}
                onChange={(e) => setNewCustomIconUrl(e.target.value)}
                placeholder="https://... or upload custom icon"
                className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="social-icons"
                accept="image/*"
                label="Select Icon"
                onQueueFiles={queueFiles}
                onQueued={(items) => {
                  const first = items[0];
                  if (!first) return;
                  if (newCustomIconUrl.startsWith("blob:")) {
                    discardPreview(newCustomIconUrl);
                  }
                  setNewCustomIconUrl(first.previewUrl);
                }}
              />
            </div>
          </div>

          <div className="sm:col-span-5 flex flex-wrap items-center justify-end gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer mr-auto">
              <input
                type="checkbox"
                checked={newPlaceholder}
                onChange={(e) => setNewPlaceholder(e.target.checked)}
                className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
              />
              Mark as Dummy / Soon
            </label>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add to List
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={addAndSaveSocialAccount}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Add &amp; Save
            </button>
          </div>
        </div>
      </form>

      {/* Configured Social Accounts List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base sm:text-lg font-bold text-white">
            Configured Social Media Accounts ({links.length})
          </h3>
          <button
            type="button"
            disabled={saving}
            onClick={() => persistChanges()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white transition disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            Save All Channels
          </button>
        </div>

        {links.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No social channels configured yet. Add one above or click &ldquo;Restore
            Missing Defaults&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {links.map((social, idx) => (
              <div
                key={social.id}
                className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-3.5 sm:p-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-3 flex items-center gap-2">
                    <span className="w-9 h-9 rounded-xl border border-white/10 bg-[#0B0C10] flex items-center justify-center text-violet-300 shrink-0">
                      <SocialIcon
                        platform={social.platform}
                        customIconUrl={social.customIconUrl}
                        alt={social.label}
                        className="w-4 h-4"
                      />
                    </span>
                    <select
                      aria-label="Social platform"
                      value={social.platform}
                      onChange={(e) =>
                        updateField(
                          social.id,
                          "platform",
                          e.target.value as SocialPlatform
                        )
                      }
                      className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-2.5 py-2 text-xs text-white"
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
                        updateField(social.id, "label", e.target.value)
                      }
                      placeholder="Display Label"
                      className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div className="sm:col-span-6 flex items-center gap-1.5">
                    <input
                      type="text"
                      aria-label="Social URL"
                      value={social.url}
                      onChange={(e) => updateField(social.id, "url", e.target.value)}
                      placeholder="https://..."
                      className="flex-1 min-w-0 rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`Move ${social.label} up`}
                      title="Move up"
                      onClick={() => moveLink(idx, -1)}
                      className="p-2 rounded-xl border border-white/10 hover:border-white/25 text-gray-300 disabled:opacity-30 cursor-pointer shrink-0"
                    >
                      <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === links.length - 1}
                      aria-label={`Move ${social.label} down`}
                      title="Move down"
                      onClick={() => moveLink(idx, 1)}
                      className="p-2 rounded-xl border border-white/10 hover:border-white/25 text-gray-300 disabled:opacity-30 cursor-pointer shrink-0"
                    >
                      <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${social.label}`}
                      title="Delete channel"
                      onClick={() => removeLink(social.id)}
                      className="p-2 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 transition cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Custom Icon & Toggles Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-white/[0.05]">
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-gray-300">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={social.active !== false}
                        onChange={(e) =>
                          updateField(social.id, "active", e.target.checked)
                        }
                        className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                      />
                      Show on website
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(social.isPlaceholder)}
                        onChange={(e) =>
                          updateField(social.id, "isPlaceholder", e.target.checked)
                        }
                        className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                      />
                      Dummy / Coming Soon
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 flex-1 sm:flex-initial sm:min-w-[260px]">
                    <input
                      type="text"
                      aria-label={`Custom icon URL for ${social.label}`}
                      value={social.customIconUrl || ""}
                      onChange={(e) =>
                        updateField(social.id, "customIconUrl", e.target.value)
                      }
                      placeholder="Optional custom icon URL..."
                      className="flex-1 min-w-[140px] rounded-lg border border-white/10 bg-[#0B0C10] px-2.5 py-1 text-[11px] text-white"
                    />
                    <CloudinaryUploadButton
                      folder="social-icons"
                      accept="image/*"
                      label="Custom Logo"
                      onQueueFiles={queueFiles}
                      onQueued={(items) => {
                        const first = items[0];
                        if (!first) return;
                        if (social.customIconUrl?.startsWith("blob:")) {
                          discardPreview(social.customIconUrl);
                        }
                        updateField(social.id, "customIconUrl", first.previewUrl);
                      }}
                    />
                    {social.customIconUrl && (
                      <button
                        type="button"
                        aria-label={`Clear custom icon for ${social.label}`}
                        title="Use default vector icon"
                        onClick={() => updateField(social.id, "customIconUrl", "")}
                        className="p-1.5 rounded-lg border border-white/10 text-gray-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                    {editedIds.includes(social.id) && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => persistChanges()}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-500 text-[11px] font-semibold text-white transition disabled:opacity-50 cursor-pointer"
                      >
                        <Save className="w-3 h-3" aria-hidden="true" />
                        Save
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Persistent Sticky Bottom Save Bar */}
      <AdminSaveBar
        dirty={hasUnsaved}
        saving={saving}
        buttonLabel="Save Social Channels"
        dirtyNote="New or edited channels are ready—click Save to keep all existing + new channels."
        idleNote="All configured social accounts are saved in Firestore."
        savedMessage={banner}
        errorMessage={error}
        onSave={() => persistChanges()}
      />
    </div>
  );
}
