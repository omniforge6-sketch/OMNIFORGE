"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Check,
  DatabaseBackup,
  Download,
  Loader2,
  Plus,
  Save,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from "lucide-react";
import { AdminSaveBar } from "@/components/admin/AdminSaveBar";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { DEFAULT_FEATURE_FLAGS } from "@/lib/feature-flags";
import {
  DEFAULT_PRIVACY_POLICY_TEXT,
  DEFAULT_TERMS_OF_SERVICE_TEXT,
} from "@/lib/legal-defaults";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import type {
  ClientLogoItem,
  FeatureFlagsConfig,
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
  const toast = useToast();
  const { queueFiles, discardPreview, commitUploads } = usePendingUploads();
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
    contactEmail: settings.contactEmail || "omniforgesupport@gmail.com",
    contactPhone: settings.contactPhone || "",
    contactNote:
      settings.contactNote ||
      "Reach out anytime for project support, service questions, or orders.",
    privacyPolicyText:
      settings.privacyPolicyText?.trim() || DEFAULT_PRIVACY_POLICY_TEXT,
    termsOfServiceText:
      settings.termsOfServiceText?.trim() || DEFAULT_TERMS_OF_SERVICE_TEXT,
    clientLogos: settings.clientLogos || ([] as ClientLogoItem[]),
    featureFlags: {
      ...DEFAULT_FEATURE_FLAGS,
      ...(settings.featureFlags || {}),
    } as FeatureFlagsConfig,
  });
  const [newLogoName, setNewLogoName] = useState("");
  const [newLogoUrl, setNewLogoUrl] = useState("");
  const [dirty, setDirty] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedBanner, setSavedBanner] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [fbBusyId, setFbBusyId] = useState<string | null>(null);
  const [fbError, setFbError] = useState("");
  const [brokenLogoIds, setBrokenLogoIds] = useState<Record<string, boolean>>({});
  const [backupManifests, setBackupManifests] = useState<
    Array<{
      id: string;
      createdAt: string;
      createdBy: string;
      type: string;
      totalDocuments: number;
      sha256: string;
    }>
  >([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMessage, setBackupMessage] = useState("");
  const [backupError, setBackupError] = useState("");

  const loadBackupManifests = useCallback(async () => {
    try {
      const res = await authFetch("/api/admin/backup");
      if (!res.ok) return;
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.manifests)) {
        setBackupManifests(data.manifests);
      }
    } catch {
      // Ignore background manifest fetch error
    }
  }, []);

  useEffect(() => {
    void loadBackupManifests();
  }, [loadBackupManifests]);

  async function handleExportBackup() {
    setBackupBusy(true);
    setBackupError("");
    setBackupMessage("");
    try {
      const res = await authFetch("/api/admin/backup?mode=export");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to export Firestore backup.");
      }
      const text = await res.text();
      const parsed = JSON.parse(text) as { totalDocuments?: number; sha256?: string };
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `omniforge-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setBackupMessage(
        `Downloaded backup (${parsed.totalDocuments ?? 0} docs · SHA-256 ${String(parsed.sha256 || "").slice(0, 12)}...).`
      );
      toast.success("Firestore backup downloaded", `${parsed.totalDocuments ?? 0} documents verified with SHA-256.`);
      await loadBackupManifests();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to download backup.";
      setBackupError(msg);
      toast.error("Backup export failed", msg);
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleVerifyBackupFile(file: File | undefined) {
    if (!file) return;
    setBackupBusy(true);
    setBackupError("");
    setBackupMessage("");
    try {
      const text = await file.text();
      const snapshot = JSON.parse(text) as unknown;
      const res = await authFetch("/api/admin/backup", {
        method: "POST",
        body: JSON.stringify({ action: "verify_checksum", snapshot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Backup verification failed.");
      }
      if (data.valid) {
        setBackupMessage(
          `Integrity verified! SHA-256 checksum matches (${String(data.computedSha256 || "").slice(0, 16)}...).`
        );
        toast.success("Backup checksum verified", "SHA-256 matches original archive.");
      } else {
        setBackupError("Checksum mismatch! This backup file appears modified or corrupted.");
        toast.error("Backup integrity check failed", "Checksum does not match.");
      }
    } catch (err) {
      setBackupError(
        err instanceof Error ? err.message : "Unable to parse or verify backup JSON."
      );
    } finally {
      setBackupBusy(false);
    }
  }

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
      contactEmail: settings.contactEmail || "omniforgesupport@gmail.com",
      contactPhone: settings.contactPhone || "",
      contactNote:
        settings.contactNote ||
        "Reach out anytime for project support, service questions, or orders.",
      privacyPolicyText:
        settings.privacyPolicyText?.trim() || DEFAULT_PRIVACY_POLICY_TEXT,
      termsOfServiceText:
        settings.termsOfServiceText?.trim() || DEFAULT_TERMS_OF_SERVICE_TEXT,
      clientLogos: settings.clientLogos || ([] as ClientLogoItem[]),
      featureFlags: {
        ...DEFAULT_FEATURE_FLAGS,
        ...(settings.featureFlags || {}),
      } as FeatureFlagsConfig,
    });
  }, [settings, dirty]);

  function updateFormFields(updater: Partial<typeof form>) {
    setForm((prev) => ({ ...prev, ...updater }));
    setDirty(true);
    setSavedBanner("");
    setSettingsError("");
  }

  function inferHeroMediaType(url: string, current: "image" | "video"): "image" | "video" {
    const clean = url.trim().toLowerCase().split("?")[0]?.split("#")[0] || "";
    if (!clean) return current;
    if (
      clean.includes("/video/upload/") ||
      clean.endsWith(".mp4") ||
      clean.endsWith(".webm") ||
      clean.endsWith(".mov") ||
      clean.endsWith(".m4v")
    ) {
      return "video";
    }
    return current;
  }

  function isValidOptionalAssetUrl(raw: string): boolean {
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

  async function moderateFeedback(id: string, status: FeedbackStatus) {
    const targetItem = feedback.find((item) => item.id === id);
    const previousStatus = targetItem?.status;
    setFbBusyId(id);
    setFbError("");
    try {
      const res = await authFetch(`/api/feedback/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update feedback status.");
      await onRefresh();
      toast.success(
        status === "approved" ? "Review approved" : "Review hidden",
        targetItem?.clientName ? `Updated review by ${targetItem.clientName}.` : undefined,
        previousStatus && previousStatus !== status
          ? {
              label: "Undo",
              onClick: async () => {
                const revertRes = await authFetch(`/api/feedback/${id}`, {
                  method: "PATCH",
                  body: JSON.stringify({ status: previousStatus }),
                });
                const revertData = await revertRes.json().catch(() => ({}));
                if (!revertRes.ok) {
                  throw new Error(revertData.error || "Could not restore review status.");
                }
                await onRefresh();
                toast.info("Review status restored", `Restored to "${previousStatus}".`);
              },
            }
          : undefined
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to update feedback status.";
      setFbError(msg);
      toast.error("Moderation update failed", msg);
    } finally {
      setFbBusyId(null);
    }
  }

  async function relinkFeedbackProject(id: string, projectId: string) {
    setFbBusyId(id);
    setFbError("");
    try {
      const res = await authFetch(`/api/feedback/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ projectId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to relink feedback project.");
      await onRefresh();
    } catch (err) {
      setFbError(err instanceof Error ? err.message : "Failed to relink feedback project.");
    } finally {
      setFbBusyId(null);
    }
  }

  async function deleteFeedback(id: string) {
    if (!confirm("Delete this client review?")) return;
    setFbBusyId(id);
    setFbError("");
    try {
      const res = await authFetch(`/api/feedback/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete feedback.");
      await onRefresh();
    } catch (err) {
      setFbError(err instanceof Error ? err.message : "Failed to delete feedback.");
    } finally {
      setFbBusyId(null);
    }
  }

  function addClientLogo() {
    if (!newLogoName.trim()) {
      setSettingsError("Please enter a Client Brand Name before adding.");
      return;
    }
    if (!isValidOptionalAssetUrl(newLogoUrl)) {
      setSettingsError("Logo URL must be an https://, http://, or local /path.");
      return;
    }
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

  async function saveSettingsPayload(
    overrideLogos?: ClientLogoItem[],
    clearLogoDraftAfterSave = false
  ) {
    setSavingSettings(true);
    setSavedBanner("");
    setSettingsError("");
    try {
      let nextLogos = overrideLogos || form.clientLogos;
      let shouldClearDraft = clearLogoDraftAfterSave;
      if (!overrideLogos && newLogoName.trim()) {
        if (!isValidOptionalAssetUrl(newLogoUrl)) {
          throw new Error("Logo URL must be an https://, http://, or local /path.");
        }
        nextLogos = [
          ...nextLogos,
          {
            id: `logo-${Date.now()}`,
            name: newLogoName.trim(),
            logoUrl: newLogoUrl.trim(),
          },
        ];
        shouldClearDraft = true;
      }

      if (!isValidOptionalAssetUrl(form.brandLogoUrl)) {
        throw new Error("Brand Logo URL must be an https://, http://, or local /path.");
      }
      if (!isValidOptionalAssetUrl(form.heroMediaUrl)) {
        throw new Error("Hero Media URL must be a valid https:// or http:// link.");
      }

      const notificationEmails = form.notificationEmailsText
        .split(",")
        .map((e) => e.trim())
        .filter(Boolean);

      const uploadSession = await commitUploads([
        form.brandLogoUrl,
        form.heroMediaUrl,
        ...nextLogos.map((l) => l.logoUrl),
      ]);

      try {
        const resolvedBrandLogoUrl = uploadSession.resolveUrl(form.brandLogoUrl);
        const brandLogoPublicId = uploadSession.getPublicId(form.brandLogoUrl);
        const resolvedHeroMediaUrl = uploadSession.resolveUrl(form.heroMediaUrl);
        const heroMediaPublicId = uploadSession.getPublicId(form.heroMediaUrl);
        const resolvedLogos = nextLogos.map((logo) => {
          const resolvedUrl = uploadSession.resolveUrl(logo.logoUrl);
          const pid = uploadSession.getPublicId(logo.logoUrl) ?? logo.logoPublicId;
          return {
            ...logo,
            logoUrl: resolvedUrl,
            ...(pid ? { logoPublicId: pid } : {}),
          };
        });

        const res = await authFetch("/api/admin/settings", {
          method: "PATCH",
          body: JSON.stringify({
            brandName: form.brandName,
            brandLogoUrl: resolvedBrandLogoUrl,
            ...(brandLogoPublicId !== undefined ? { brandLogoPublicId } : {}),
            heroBadge: form.heroBadge,
            heroHeadline: form.heroHeadline,
            heroSubheadline: form.heroSubheadline,
            heroMediaUrl: resolvedHeroMediaUrl,
            ...(heroMediaPublicId !== undefined ? { heroMediaPublicId } : {}),
            heroMediaType: form.heroMediaType,
            requireFeedbackModeration: form.requireFeedbackModeration,
            notificationEmails,
            contactEmail: form.contactEmail.trim(),
            contactPhone: form.contactPhone.trim(),
            contactNote: form.contactNote.trim(),
            privacyPolicyText: form.privacyPolicyText,
            termsOfServiceText: form.termsOfServiceText,
            clientLogos: resolvedLogos,
            featureFlags: form.featureFlags,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || "Failed to save site settings.");
        }

        uploadSession.commitCleanup();
        setForm((prev) => ({
          ...prev,
          brandLogoUrl: resolvedBrandLogoUrl,
          heroMediaUrl: resolvedHeroMediaUrl,
          clientLogos: resolvedLogos,
        }));
        if (shouldClearDraft) {
          setNewLogoName("");
          setNewLogoUrl("");
        }
        setDirty(false);
        setSavedBanner("Site settings & client logos saved to Firestore (all existing data preserved).");
        toast.success("Website settings saved", "Changes synced to Firestore.");
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to save site settings.";
      setSettingsError(msg);
      toast.error("Settings update failed", msg);
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleAddAndSaveClientLogo() {
    if (!newLogoName.trim()) {
      setSettingsError("Please enter a Client Brand Name before saving.");
      return;
    }
    if (!isValidOptionalAssetUrl(newLogoUrl)) {
      setSettingsError("Logo URL must be an https://, http://, or local /path.");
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
    await saveSettingsPayload(nextLogos, true);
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

        {fbError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300"
          >
            {fbError}
          </div>
        )}

        {filteredFeedback.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No reviews in this filter.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredFeedback.map((item) => {
              const fbBusy = fbBusyId === item.id;
              const hasProjectOption =
                !item.projectId || projects.some((p) => p.id === item.projectId);
              return (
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
                      <span className="text-xs text-gray-400 break-all">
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
                    <div className="flex items-center gap-1 mt-1" aria-label={`Rated ${item.rating} out of 5`}>
                      {Array.from({ length: Math.min(5, Math.max(0, Math.round(item.rating || 0))) }).map((_, i) => (
                        <Star
                          key={i}
                          className="w-3.5 h-3.5 text-amber-400 fill-amber-400"
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={fbBusy}
                      onClick={() => moderateFeedback(item.id, "approved")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs text-emerald-300 cursor-pointer disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      Approve
                    </button>
                    <button
                      type="button"
                      disabled={fbBusy}
                      onClick={() => moderateFeedback(item.id, "rejected")}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-xs text-amber-300 cursor-pointer disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Hide
                    </button>
                    <button
                      type="button"
                      disabled={fbBusy}
                      onClick={() => deleteFeedback(item.id)}
                      aria-label={`Delete feedback from ${item.clientName}`}
                      title="Delete review"
                      className="p-1.5 rounded-xl border border-white/10 hover:border-rose-500/40 text-rose-300 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <p className="text-sm text-gray-200">&ldquo;{item.comment}&rdquo;</p>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label htmlFor={`fb-project-${item.id}`} className="text-xs text-gray-400">
                    Linked Project:
                  </label>
                  <select
                    id={`fb-project-${item.id}`}
                    disabled={fbBusy}
                    value={item.projectId || ""}
                    onChange={(e) => relinkFeedbackProject(item.id, e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-1.5 text-xs text-white disabled:opacity-50"
                  >
                    <option value="">General Studio Collaboration</option>
                    {!hasProjectOption && item.projectId && (
                      <option value={item.projectId}>
                        {item.projectTitle || "Archived Project"} (unlisted)
                      </option>
                    )}
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              );
            })}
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
            <label htmlFor="settings-brand-name" className="block text-xs text-gray-300 mb-1">
              Brand Name
            </label>
            <input
              id="settings-brand-name"
              type="text"
              value={form.brandName}
              onChange={(e) => updateFormFields({ brandName: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div>
            <label htmlFor="settings-brand-logo" className="block text-xs text-gray-300 mb-1">
              Brand Logo URL
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {form.brandLogoUrl && (
                <img
                  src={form.brandLogoUrl}
                  alt="Brand logo preview"
                  className="w-8 h-8 rounded-lg object-contain border border-white/10 bg-[#06070A] shrink-0"
                />
              )}
              <input
                id="settings-brand-logo"
                type="text"
                value={form.brandLogoUrl}
                onChange={(e) => {
                  if (form.brandLogoUrl.startsWith("blob:")) {
                    discardPreview(form.brandLogoUrl);
                  }
                  updateFormFields({ brandLogoUrl: e.target.value });
                }}
                className="flex-1 min-w-[140px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <CloudinaryUploadButton
                folder="logos"
                accept="image/*"
                label="Select Logo"
                onQueueFiles={queueFiles}
                onQueued={(items) => {
                  const first = items[0];
                  if (!first) return;
                  if (form.brandLogoUrl.startsWith("blob:")) {
                    discardPreview(form.brandLogoUrl);
                  }
                  updateFormFields({ brandLogoUrl: first.previewUrl });
                }}
              />
            </div>
          </div>
        </div>

        <div>
          <label htmlFor="settings-hero-badge" className="block text-xs text-gray-300 mb-1">
            Hero Badge
          </label>
          <input
            id="settings-hero-badge"
            type="text"
            value={form.heroBadge}
            onChange={(e) => updateFormFields({ heroBadge: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label htmlFor="settings-hero-headline" className="block text-xs text-gray-300 mb-1">
            Hero Headline
          </label>
          <input
            id="settings-hero-headline"
            type="text"
            value={form.heroHeadline}
            onChange={(e) => updateFormFields({ heroHeadline: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div>
          <label htmlFor="settings-hero-subheadline" className="block text-xs text-gray-300 mb-1">
            Hero Subheadline
          </label>
          <textarea
            id="settings-hero-subheadline"
            rows={2}
            value={form.heroSubheadline}
            onChange={(e) => updateFormFields({ heroSubheadline: e.target.value })}
            className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="settings-hero-media" className="block text-xs text-gray-300 mb-1">
              Hero Showcase Photo/Video (Cloudinary)
            </label>
            <div className="flex flex-wrap gap-2">
              <input
                id="settings-hero-media"
                type="text"
                value={form.heroMediaUrl}
                onChange={(e) =>
                  updateFormFields({
                    heroMediaUrl: e.target.value,
                    heroMediaType: inferHeroMediaType(e.target.value, form.heroMediaType),
                  })
                }
                placeholder="Optional custom Cloudinary hero reel..."
                className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white"
              />
              <select
                aria-label="Hero media type"
                value={form.heroMediaType}
                onChange={(e) =>
                  updateFormFields({
                    heroMediaType: e.target.value === "video" ? "video" : "image",
                  })
                }
                className="rounded-xl border border-white/10 bg-[#0B0C10] px-2.5 py-2 text-xs text-white"
              >
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
              <CloudinaryUploadButton
                folder="hero"
                label="Select Hero Media"
                onQueueFiles={queueFiles}
                onQueued={(items) => {
                  const first = items[0];
                  if (!first) return;
                  if (form.heroMediaUrl.startsWith("blob:")) {
                    discardPreview(form.heroMediaUrl);
                  }
                  updateFormFields({
                    heroMediaUrl: first.previewUrl,
                    heroMediaType:
                      first.resourceType === "video" ? "video" : "image",
                  });
                }}
              />
            </div>
            {form.heroMediaUrl && isImageMediaUrl(form.heroMediaUrl, form.heroMediaType) && (
              <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-xs">
                <AutoResizeImage
                  src={form.heroMediaUrl}
                  alt={form.brandName || "Hero media preview"}
                  caption="Hero Showcase Media"
                  fitMode="fluid"
                  containerClassName="w-full"
                  imgClassName="max-h-40"
                  expandButtonPosition="top-right"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="settings-notify-emails" className="block text-xs text-gray-300 mb-1">
              Extra Lead Notification Emails (comma-separated)
            </label>
            <input
              id="settings-notify-emails"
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

        {/* Public Contact Page & Support Email */}
        <div className="rounded-2xl border border-violet-500/25 bg-[#0B0C10] p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-white">
              Public Contact Page &amp; Support Email
            </p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Displayed when visitors click <strong className="text-violet-300">Contact</strong>{" "}
              at the bottom of the website (<code className="text-violet-300">/contact</code>).
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="settings-contact-email" className="block text-xs text-gray-300 mb-1">
                Public Support Email
              </label>
              <input
                id="settings-contact-email"
                type="email"
                value={form.contactEmail}
                onChange={(e) =>
                  updateFormFields({ contactEmail: e.target.value })
                }
                placeholder="omniforgesupport@gmail.com"
                className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="settings-contact-phone" className="block text-xs text-gray-300 mb-1">
                Support Phone / WhatsApp (Optional)
              </label>
              <input
                id="settings-contact-phone"
                type="text"
                value={form.contactPhone}
                onChange={(e) =>
                  updateFormFields({ contactPhone: e.target.value })
                }
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
            </div>
          </div>
          <div>
            <label htmlFor="settings-contact-note" className="block text-xs text-gray-300 mb-1">
              Contact Note / Availability
            </label>
            <input
              id="settings-contact-note"
              type="text"
              value={form.contactNote}
              onChange={(e) =>
                updateFormFields({ contactNote: e.target.value })
              }
              placeholder="Reach out anytime for project support, service questions, or orders."
              className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Admin-Managed Privacy Policy & Terms of Service */}
        <div className="rounded-2xl border border-violet-500/25 bg-[#0B0C10] p-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-white">
              Privacy Policy &amp; Terms of Service Editor
            </p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Edit <code className="text-violet-300">/privacy</code> and{" "}
              <code className="text-violet-300">/terms</code> directly. Use{" "}
              <code className="text-gray-200">## Heading</code> for section titles and{" "}
              <code className="text-gray-200">- Item</code> for bullet points.
            </p>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="settings-privacy-policy" className="text-xs font-medium text-gray-200">
                Privacy Policy Text
              </label>
              <button
                type="button"
                onClick={() =>
                  updateFormFields({ privacyPolicyText: DEFAULT_PRIVACY_POLICY_TEXT })
                }
                className="text-[11px] text-violet-300 hover:text-violet-200 cursor-pointer"
              >
                Reset to Default
              </button>
            </div>
            <textarea
              id="settings-privacy-policy"
              rows={8}
              value={form.privacyPolicyText}
              onChange={(e) =>
                updateFormFields({ privacyPolicyText: e.target.value })
              }
              className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2.5 text-xs font-mono leading-relaxed text-gray-100 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="settings-terms" className="text-xs font-medium text-gray-200">
                Terms of Service Text
              </label>
              <button
                type="button"
                onClick={() =>
                  updateFormFields({ termsOfServiceText: DEFAULT_TERMS_OF_SERVICE_TEXT })
                }
                className="text-[11px] text-violet-300 hover:text-violet-200 cursor-pointer"
              >
                Reset to Default
              </button>
            </div>
            <textarea
              id="settings-terms"
              rows={8}
              value={form.termsOfServiceText}
              onChange={(e) =>
                updateFormFields({ termsOfServiceText: e.target.value })
              }
              className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3.5 py-2.5 text-xs font-mono leading-relaxed text-gray-100 focus:border-violet-500 focus:outline-none"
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
              aria-label="New client brand name"
              value={newLogoName}
              onChange={(e) => setNewLogoName(e.target.value)}
              placeholder="Client Brand Name"
              className="rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              aria-label="New client brand logo URL"
              value={newLogoUrl}
              onChange={(e) => setNewLogoUrl(e.target.value)}
              placeholder="Logo URL (optional)"
              className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
            />
            <CloudinaryUploadButton
              folder="logos"
              accept="image/*"
              label="Select Logo"
              onQueueFiles={queueFiles}
              onQueued={(items) => {
                const first = items[0];
                if (!first) return;
                if (newLogoUrl.startsWith("blob:")) {
                  discardPreview(newLogoUrl);
                }
                setNewLogoUrl(first.previewUrl);
              }}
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
                  {logo.logoUrl && !brokenLogoIds[logo.id] && (
                    <img
                      src={logo.logoUrl}
                      alt={logo.name}
                      onError={() =>
                        setBrokenLogoIds((prev) => ({ ...prev, [logo.id]: true }))
                      }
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
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Lightweight Feature Flags & Rollout Controls */}
        <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
          <div>
            <p className="text-xs font-semibold text-white">
              Feature Flags &amp; Module Toggles
            </p>
            <p className="text-[11px] text-gray-400 mt-0.5">
              Enable or temporarily pause public showcase sections or submissions without redeploying code.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs text-gray-200">
            {[
              {
                key: "enablePortfolioShowcase" as const,
                label: "Show Portfolio Projects Showcase",
              },
              {
                key: "enableProductsShowcase" as const,
                label: "Show Enterprise Products & 3D Showcase",
              },
              {
                key: "enableHireUsRequests" as const,
                label: "Accept New Hire Us / Build Requests",
              },
              {
                key: "enableClientFeedbackSubmission" as const,
                label: "Allow Client Feedback Submissions",
              },
              {
                key: "enableMemberSelfSubmissions" as const,
                label: "Allow Member Service/Product Submissions",
              },
              {
                key: "maintenanceBannerEnabled" as const,
                label: "Display Maintenance Notice Banner",
              },
            ].map((item) => (
              <label
                key={item.key}
                className="inline-flex items-center gap-2.5 rounded-xl border border-white/[0.06] bg-[#11131A] px-3 py-2 cursor-pointer hover:border-white/15"
              >
                <input
                  type="checkbox"
                  checked={Boolean(form.featureFlags[item.key])}
                  onChange={(e) =>
                    updateFormFields({
                      featureFlags: {
                        ...form.featureFlags,
                        [item.key]: e.target.checked,
                      },
                    })
                  }
                  className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>

          {form.featureFlags.maintenanceBannerEnabled && (
            <div>
              <label
                htmlFor="maintenance-banner-msg"
                className="block text-[11px] text-gray-400 mb-1"
              >
                Maintenance Banner Message
              </label>
              <input
                id="maintenance-banner-msg"
                type="text"
                maxLength={240}
                value={form.featureFlags.maintenanceBannerMessage || ""}
                onChange={(e) =>
                  updateFormFields({
                    featureFlags: {
                      ...form.featureFlags,
                      maintenanceBannerMessage: e.target.value,
                    },
                  })
                }
                placeholder="Scheduled maintenance window in progress..."
                className="w-full rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
              />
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

      {/* Automated Data Backups & Checksum Integrity */}
      <div className="rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <DatabaseBackup className="w-5 h-5 text-violet-400" aria-hidden="true" />
              Database Backup &amp; Integrity Verification
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Export all Firestore collections into a SHA-256 checksummed JSON archive or verify an existing snapshot before restoration.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleExportBackup}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {backupBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Export Full JSON Backup
            </button>
            <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-medium text-gray-200 cursor-pointer">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Verify Backup File
              <input
                type="file"
                accept="application/json,.json"
                disabled={backupBusy}
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handleVerifyBackupFile(f);
                }}
              />
            </label>
          </div>
        </div>

        {backupMessage && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200"
          >
            {backupMessage}
          </div>
        )}
        {backupError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200"
          >
            {backupError}
          </div>
        )}

        {backupManifests.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Recent Recorded Backup Manifests
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {backupManifests.slice(0, 6).map((m) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-white/[0.08] bg-[#0B0C10] px-3.5 py-2.5 text-xs flex items-center justify-between gap-2 min-w-0"
                >
                  <div className="min-w-0">
                    <p className="text-white font-medium truncate">
                      {new Date(m.createdAt).toLocaleString()}
                    </p>
                    <p className="text-[11px] text-gray-400 truncate">
                      {m.totalDocuments} docs · {m.type} · {m.createdBy}
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/10 text-violet-300">
                    {String(m.sha256 || "").slice(0, 10)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
