"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, CheckCircle2, Edit3, FolderKanban, LayoutGrid, Megaphone, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { AVAILABLE_SERVICE_ICONS, ServiceIcon } from "@/components/ServiceIcon";
import { useToast } from "@/context/ToastContext";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import { computeServiceBentoLayout } from "@/lib/service-bento-layout";
import {
  getDefaultServiceCapabilityGroups,
  getServiceCapabilityGroups,
} from "@/lib/service-catalog-details";
import { collectServiceImages, sanitizeHttpUrl } from "@/lib/validation-core";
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
  startingPrice: "₹5,000+",
  turnaround: "2–4 weeks",
  mediaUrl: "",
  mediaType: "image" as "image" | "video",
  images: [] as string[],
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
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [detailGroups, setDetailGroups] = useState<
    Array<{ title: string; itemsText: string }>
  >([]);
  const [manualServiceImageUrl, setManualServiceImageUrl] = useState("");
  const [notifyClients, setNotifyClients] = useState(false);
  const [notifyAudience, setNotifyAudience] =
    useState<BroadcastAudience>("active_clients");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [launchNotice, setLaunchNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [savingLayout, setSavingLayout] = useState(false);
  const [draftLayout, setDraftLayout] = useState<
    Record<string, { bentoSpan: BentoSpan; order: number }>
  >({});
  const [error, setError] = useState("");
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>("All");
  const [newCategoryName, setNewCategoryName] = useState("");

  const serverLayoutMap = useMemo(() => {
    const map: Record<string, { bentoSpan: BentoSpan; order: number }> = {};
    services.forEach((s, idx) => {
      map[s.id] = {
        bentoSpan:
          s.bentoSpan === "wide" || s.bentoSpan === "tall"
            ? s.bentoSpan
            : "standard",
        order: typeof s.order === "number" ? s.order : idx + 1,
      };
    });
    return map;
  }, [services]);

  const changedLayoutIds = useMemo(() => {
    const changed: string[] = [];
    for (const svc of services) {
      const server = serverLayoutMap[svc.id];
      const draft = draftLayout[svc.id];
      if (!server || !draft) continue;
      if (draft.bentoSpan !== server.bentoSpan || draft.order !== server.order) {
        changed.push(svc.id);
      }
    }
    return changed;
  }, [services, serverLayoutMap, draftLayout]);

  const layoutDirty = changedLayoutIds.length > 0;

  useEffect(() => {
    if (!layoutDirty) {
      setDraftLayout(serverLayoutMap);
    }
  }, [serverLayoutMap, layoutDirty]);

  const getDraftSpan = (svc: ServiceItem): BentoSpan =>
    draftLayout[svc.id]?.bentoSpan ||
    (svc.bentoSpan === "wide" || svc.bentoSpan === "tall"
      ? svc.bentoSpan
      : "standard");

  const getDraftOrder = (svc: ServiceItem): number =>
    draftLayout[svc.id]?.order ?? svc.order ?? 999;

  const liveServices = useMemo(
    () =>
      services
        .filter((s) => s.published !== false)
        .map((s) => ({
          ...s,
          bentoSpan:
            draftLayout[s.id]?.bentoSpan ||
            (s.bentoSpan === "wide" || s.bentoSpan === "tall"
              ? s.bentoSpan
              : "standard"),
          order: draftLayout[s.id]?.order ?? s.order ?? 999,
        }))
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999)),
    [services, draftLayout]
  );

  function stageSpanChange(svc: ServiceItem, nextSpan: BentoSpan) {
    setError("");
    setLaunchNotice("");
    setDraftLayout((prev) => {
      const current = prev[svc.id] || serverLayoutMap[svc.id] || {
        bentoSpan: "standard" as BentoSpan,
        order: svc.order ?? 1,
      };
      return {
        ...prev,
        [svc.id]: { ...current, bentoSpan: nextSpan },
      };
    });
  }

  function stageMoveOrder(svc: ServiceItem, direction: -1 | 1, onlyLive = false) {
    const baseList = onlyLive
      ? services.filter((s) => s.published !== false)
      : [...services];
    const ordered = [...baseList].sort(
      (a, b) =>
        (draftLayout[a.id]?.order ?? a.order ?? 999) -
        (draftLayout[b.id]?.order ?? b.order ?? 999)
    );
    const idx = ordered.findIndex((s) => s.id === svc.id);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;

    setError("");
    setLaunchNotice("");
    const reordered = [...ordered];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    setDraftLayout((prev) => {
      const next = { ...prev };
      reordered.forEach((item, pos) => {
        const existing = next[item.id] || serverLayoutMap[item.id] || {
          bentoSpan: "standard" as BentoSpan,
          order: pos + 1,
        };
        next[item.id] = { ...existing, order: pos + 1 };
      });
      return next;
    });
  }

  function handleResetLayout() {
    setDraftLayout(serverLayoutMap);
    setError("");
  }

  async function handleSaveLayout() {
    if (!layoutDirty) return;
    setSavingLayout(true);
    setError("");
    setLaunchNotice("");
    try {
      const results = await Promise.all(
        changedLayoutIds.map((id) =>
          authFetch(`/api/services/${id}`, {
            method: "PATCH",
            body: JSON.stringify({
              bentoSpan: draftLayout[id].bentoSpan,
              order: draftLayout[id].order,
            }),
          })
        )
      );
      if (results.some((r) => !r.ok)) {
        throw new Error("Some card layout updates failed. Please retry.");
      }
      setLaunchNotice(
        `Saved layout preview to website (${changedLayoutIds.length} card${
          changedLayoutIds.length === 1 ? "" : "s"
        } updated).`
      );
      toast.success(
        "Service card layout published!",
        `Updated ${changedLayoutIds.length} card${changedLayoutIds.length === 1 ? "" : "s"} on the live website.`
      );
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save card layout.";
      setError(msg);
      toast.error("Save failed", msg);
    } finally {
      setSavingLayout(false);
    }
  }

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

  useEffect(() => {
    if (!formOpen) {
      clearAll();
    }
  }, [formOpen, clearAll]);

  function openNew(presetCategory?: string) {
    clearAll();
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
    setDetailGroups([]);
    setManualServiceImageUrl("");
    setNotifyClients(false);
    setNotifyMessage("");
    setFormOpen(true);
    setError("");
    scrollToForm();
  }

  function openEdit(svc: ServiceItem) {
    clearAll();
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
      images: collectServiceImages(svc),
      order: svc.order ?? 1,
      published: svc.published !== false,
    });
    setDetailGroups(
      getServiceCapabilityGroups(svc).map((g) => ({
        title: g.title,
        itemsText: g.items.join("\n"),
      }))
    );
    setManualServiceImageUrl("");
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

      const rawMediaUrl = form.mediaUrl.trim();
      if (rawMediaUrl && !rawMediaUrl.startsWith("blob:")) {
        const parsed = new URL(
          rawMediaUrl.startsWith("/") ? `https://omniforge.local${rawMediaUrl}` : rawMediaUrl
        );
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("Media URL must start with https:// or http://.");
        }
      }

      const deliverables = form.deliverablesText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const sanitizedDetailGroups = detailGroups
        .map((g) => ({
          title: g.title.trim(),
          items: g.itemsText
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean),
        }))
        .filter((g) => g.title || g.items.length > 0);

      const pendingManualUrls = manualServiceImageUrl
        .split(/\r?\n/)
        .map((u) => sanitizeHttpUrl(u, { allowRelative: true }))
        .filter(Boolean);
      if (manualServiceImageUrl.trim() && pendingManualUrls.length === 0) {
        throw new Error("Photo URL must be a valid https:// or http:// link.");
      }

      const candidateImages = Array.from(
        new Set([...form.images, ...pendingManualUrls])
      ).slice(0, 15);

      const uploadSession = await commitUploads([rawMediaUrl, ...candidateImages]);

      try {
        const resolvedMediaUrl = uploadSession.resolveUrl(rawMediaUrl);
        const resolvedImages = Array.from(
          new Set(candidateImages.map((u) => uploadSession.resolveUrl(u)).filter(Boolean))
        ).slice(0, 15);
        const effectiveMediaUrl = resolvedMediaUrl || resolvedImages[0] || "";
        const effectiveMediaType = resolvedMediaUrl ? form.mediaType : "image";
        const effectiveMediaPublicId = effectiveMediaUrl
          ? uploadSession.getPublicId(rawMediaUrl || candidateImages[0] || "")
          : undefined;
        const imagePublicIds = candidateImages
          .map((orig) => uploadSession.getPublicId(orig))
          .filter((p): p is string => Boolean(p));

        const payload = {
          title,
          category,
          tagline,
          description: form.description.trim(),
          icon: form.icon,
          bentoSpan: form.bentoSpan,
          deliverables,
          detailGroups: sanitizedDetailGroups,
          startingPrice: form.startingPrice.trim(),
          turnaround: form.turnaround.trim(),
          mediaUrl: effectiveMediaUrl,
          ...(effectiveMediaPublicId ? { mediaPublicId: effectiveMediaPublicId } : {}),
          mediaType: effectiveMediaType,
          images: resolvedImages,
          ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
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

        uploadSession.commitCleanup();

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

        setManualServiceImageUrl("");
        setFormOpen(false);
        setEditingId(null);
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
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

      {/* Bigger Interactive Preview & Draft Save Controls */}
      {liveServices.length > 0 && (() => {
        const previewLayout = computeServiceBentoLayout(liveServices);
        return (
          <div
            className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition ${
              layoutDirty
                ? "border-amber-500/50 bg-[#151722] shadow-[0_0_24px_rgba(245,158,11,0.12)]"
                : "border-violet-500/25 bg-[#11131A]"
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <LayoutGrid className="w-5 h-5 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-sm sm:text-base font-bold text-white">
                    Desktop Service Card Preview ({liveServices.length} Live)
                  </h3>
                  <p className="text-xs text-gray-300 mt-0.5">
                    Arrange cards below first (<strong className="text-white">Std</strong>,{" "}
                    <strong className="text-white">Tall</strong>,{" "}
                    <strong className="text-white">Wide</strong> or{" "}
                    <strong className="text-white">↑ / ↓</strong>), check the preview,
                    and click <strong className="text-violet-300">Save Changes</strong> to
                    push to the website.
                  </p>
                </div>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-[11px] font-semibold shrink-0 ${
                  layoutDirty
                    ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                    : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                }`}
              >
                {layoutDirty
                  ? `Preview Draft (${changedLayoutIds.length} unsaved)`
                  : "Live on Website"}
              </span>
            </div>

            <div
              className={`${previewLayout.previewContainerClass.replace(/\bgap-\S+/g, "")} gap-2.5 sm:gap-3 rounded-xl border border-white/10 bg-[#0B0C10] p-3 sm:p-4 auto-rows-[minmax(125px,auto)]`}
            >
              {liveServices.map((svc, idx) => {
                const p = previewLayout.placements[svc.id];
                if (!p) return null;
                const activeSpan = getDraftSpan(svc);
                const thumbUrl = collectServiceImages(svc)[0];
                const isModified = changedLayoutIds.includes(svc.id);
                return (
                  <div
                    key={svc.id}
                    className={`${p.previewClass} rounded-xl border p-3 flex flex-col justify-between gap-2.5 min-h-[125px] transition ${
                      isModified
                        ? "border-amber-400/60 bg-amber-500/10"
                        : "border-violet-500/40 bg-violet-600/12"
                    }`}
                  >
                    {p.layoutMode === "stacked" ? (
                      <div className="flex-1 flex flex-col justify-between gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[10px] font-mono text-violet-300">
                            #{idx + 1} · COMPACT
                          </span>
                          <span className="hidden sm:inline-block rounded-md border border-white/15 bg-[#0B0C10]/80 px-2 py-0.5 text-[10px] font-mono text-gray-200 shrink-0 truncate max-w-[110px]">
                            {svc.category}
                          </span>
                        </div>
                        <div className="flex-1 flex items-center justify-center my-auto">
                          {thumbUrl && isImageMediaUrl(thumbUrl, "image") ? (
                            <img
                              src={thumbUrl}
                              alt={svc.title}
                              className="w-full h-16 rounded-lg object-contain border border-white/15 bg-[#06070A] p-0.5"
                            />
                          ) : (
                            <div className="w-full h-16 rounded-lg bg-violet-600/20 border border-violet-500/35 flex items-center justify-center text-violet-200">
                              <ServiceIcon name={svc.icon} className="w-5 h-5" />
                            </div>
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                          {svc.title}
                        </p>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {thumbUrl && isImageMediaUrl(thumbUrl, "image") ? (
                            <img
                              src={thumbUrl}
                              alt={svc.title}
                              className="w-9 h-9 rounded-lg object-cover border border-white/15 bg-[#06070A] shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-violet-600/25 border border-violet-500/40 flex items-center justify-center text-violet-200 shrink-0">
                              <ServiceIcon name={svc.icon} className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <span className="inline-flex items-center gap-1 text-[10px] font-mono text-violet-300">
                              #{idx + 1} ·{" "}
                              {p.layoutMode === "tall" ? "VERTICAL" : "HORIZONTAL"}
                            </span>
                            <p className="text-xs sm:text-sm font-bold text-white leading-snug line-clamp-2">
                              {svc.title}
                            </p>
                          </div>
                        </div>
                        <span className="hidden sm:inline-block rounded-md border border-white/15 bg-[#0B0C10]/80 px-2 py-0.5 text-[10px] font-mono text-gray-200 shrink-0">
                          {svc.category}
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-white/10">
                      <div className="inline-flex items-center gap-0.5 rounded-lg border border-white/15 bg-[#0B0C10] p-0.5">
                        {(["standard", "tall", "wide"] as BentoSpan[]).map((span) => {
                          const active = activeSpan === span;
                          const label =
                            span === "tall" ? "Tall" : span === "wide" ? "Wide" : "Std";
                          return (
                            <button
                              key={span}
                              type="button"
                              disabled={savingLayout}
                              onClick={() => stageSpanChange(svc, span)}
                              className={`px-2 py-1 rounded text-[10px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                                active
                                  ? "bg-violet-600 text-white"
                                  : "text-gray-300 hover:text-white hover:bg-white/[0.08]"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={savingLayout || idx === 0}
                          aria-label={`Move ${svc.title} earlier`}
                          onClick={() => stageMoveOrder(svc, -1, true)}
                          className="p-1.5 rounded-lg border border-white/15 bg-[#0B0C10] text-gray-200 hover:text-white hover:border-violet-400 transition cursor-pointer disabled:opacity-30"
                        >
                          <ArrowUp className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={savingLayout || idx === liveServices.length - 1}
                          aria-label={`Move ${svc.title} later`}
                          onClick={() => stageMoveOrder(svc, 1, true)}
                          className="p-1.5 rounded-lg border border-white/15 bg-[#0B0C10] text-gray-200 hover:text-white hover:border-violet-400 transition cursor-pointer disabled:opacity-30"
                        >
                          <ArrowDown className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.08]">
              <p className="text-[11px] sm:text-xs text-gray-300">
                {layoutDirty
                  ? "Preview updated! Website visitors still see the previous layout until you save."
                  : "Change any card size or order above to preview before publishing."}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {layoutDirty && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={savingLayout}
                    onClick={handleResetLayout}
                  >
                    Reset Preview
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="sm"
                  loading={savingLayout}
                  disabled={!layoutDirty || savingLayout}
                  onClick={() => void handleSaveLayout()}
                >
                  {!savingLayout && <Save className="w-3.5 h-3.5" aria-hidden="true" />}
                  {savingLayout ? "Saving..." : "Save Changes"}
                </Button>
              </div>
            </div>
          </div>
        );
      })()}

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
                <option value="standard">Standard (Compact)</option>
                <option value="tall">Tall (Vertical — 2 rows)</option>
                <option value="wide">Wide (Horizontal — 2× width)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Starting Price (INR ₹)</label>
              <input
                type="text"
                value={form.startingPrice}
                onChange={(e) => setForm({ ...form, startingPrice: e.target.value })}
                placeholder="₹5,000+"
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
                Service Card Cover Image / Video URL (shown on the Services cards &amp; detail view)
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
                  label="Select Cover"
                  onQueueFiles={queueFiles}
                  onQueued={(items) => {
                    const first = items[0];
                    if (!first) return;
                    setForm((prev) => {
                      if (
                        prev.mediaUrl &&
                        prev.mediaUrl.startsWith("blob:") &&
                        !prev.images.includes(prev.mediaUrl)
                      ) {
                        discardPreview(prev.mediaUrl);
                      }
                      const nextImages =
                        first.resourceType !== "video" && !prev.images.includes(first.previewUrl)
                          ? [first.previewUrl, ...prev.images].slice(0, 15)
                          : prev.images;
                      return {
                        ...prev,
                        mediaUrl: first.previewUrl,
                        mediaType: first.resourceType === "video" ? "video" : "image",
                        images: nextImages,
                      };
                    });
                  }}
                />
              </div>
            </div>
          </div>

          {/* Service Photos Gallery (Multiple Photos) */}
          <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">
                  Service Photos Gallery ({form.images.length}/15)
                </p>
                <p className="text-[11px] text-gray-400">
                  Preview photos locally first — files only upload to Cloudinary when you click Save.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="services"
                accept="image/*"
                multiple
                label="Add Multiple Photos"
                onQueueFiles={queueFiles}
                onQueued={(items) =>
                  setForm((prev) => {
                    const added = items
                      .map((item) => item.previewUrl)
                      .filter((u) => !prev.images.includes(u));
                    const nextImages = [...prev.images, ...added].slice(0, 15);
                    return {
                      ...prev,
                      images: nextImages,
                      mediaUrl: prev.mediaUrl || nextImages[0] || "",
                      mediaType: prev.mediaUrl ? prev.mediaType : "image",
                    };
                  })
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Add service photo URL"
                value={manualServiceImageUrl}
                onChange={(e) => setManualServiceImageUrl(e.target.value)}
                placeholder="Or paste photo URL (https://...)"
                className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  const urls = manualServiceImageUrl
                    .split(/\r?\n/)
                    .map((u) => sanitizeHttpUrl(u, { allowRelative: true }))
                    .filter(Boolean);
                  if (urls.length === 0) {
                    if (manualServiceImageUrl.trim()) {
                      setError("Please enter a valid http(s) photo URL.");
                    }
                    return;
                  }
                  setError("");
                  setForm((prev) => {
                    const merged = Array.from(new Set([...prev.images, ...urls])).slice(0, 15);
                    return {
                      ...prev,
                      images: merged,
                      mediaUrl: prev.mediaUrl || merged[0] || "",
                      mediaType: prev.mediaUrl ? prev.mediaType : "image",
                    };
                  });
                  setManualServiceImageUrl("");
                }}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-gray-200 hover:bg-white/5 cursor-pointer"
              >
                Add Photo
              </button>
            </div>

            {form.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {form.images.map((imgUrl, idx) => {
                  const isCover = form.mediaUrl === imgUrl && form.mediaType === "image";
                  return (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className="relative rounded-xl border border-white/10 bg-[#06070A] overflow-hidden aspect-video flex items-center justify-center"
                    >
                      <AutoResizeImage
                        src={imgUrl}
                        alt={`${form.title || "Service"} photo ${idx + 1}`}
                        caption={form.tagline || `Photo ${idx + 1}`}
                        gallery={form.images.map((u, i) => ({
                          url: u,
                          title: form.title || "Service Photo",
                          caption: `Photo ${i + 1} of ${form.images.length}`,
                        }))}
                        galleryIndex={idx}
                        fitMode="contain"
                        containerClassName="w-full h-full"
                        expandButtonPosition="bottom-right"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            mediaUrl: imgUrl,
                            mediaType: "image",
                            images: [imgUrl, ...prev.images.filter((u) => u !== imgUrl)],
                          }))
                        }
                        className={`absolute top-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          isCover
                            ? "bg-violet-600 text-white"
                            : "bg-black/75 text-gray-200 hover:bg-violet-600/80"
                        }`}
                      >
                        {isCover ? "Cover" : "Set Cover"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          discardPreview(imgUrl);
                          setForm((prev) => {
                            const nextImages = prev.images.filter((_, i) => i !== idx);
                            const removedWasCover =
                              prev.mediaUrl === imgUrl && prev.mediaType === "image";
                            return {
                              ...prev,
                              images: nextImages,
                              mediaUrl: removedWasCover
                                ? nextImages[0] || ""
                                : prev.mediaUrl,
                            };
                          });
                        }}
                        aria-label={`Remove service photo ${idx + 1}`}
                        className="absolute top-1.5 right-1.5 z-20 p-1 rounded-md bg-black/75 text-rose-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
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

          {/* Admin-managed "View" Section Details (Sub-Services & Capabilities) */}
          <div className="rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-semibold text-white">
                  &ldquo;View&rdquo; Section Details (Sub-Services &amp; Features)
                </h4>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  Everything listed here appears when visitors click{" "}
                  <strong className="text-violet-300">View</strong> on this service card.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const defaults = getDefaultServiceCapabilityGroups({
                      category: form.category,
                      slug: "",
                      title: form.title,
                    });
                    if (defaults.length === 0) {
                      setError(
                        "No built-in template matched this category. Click + Add Group to create custom sections."
                      );
                      return;
                    }
                    setError("");
                    setDetailGroups(
                      defaults.map((g) => ({
                        title: g.title,
                        itemsText: g.items.join("\n"),
                      }))
                    );
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.04] hover:bg-white/[0.1] px-2.5 py-1.5 text-[11px] font-medium text-gray-200 transition cursor-pointer"
                >
                  Load Defaults
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDetailGroups((prev) => [
                      ...prev,
                      { title: "", itemsText: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-violet-500/45 bg-violet-600/20 hover:bg-violet-600/35 px-2.5 py-1.5 text-[11px] font-semibold text-violet-100 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Group
                </button>
              </div>
            </div>

            {detailGroups.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#11131A]/70 p-4 text-center text-[11px] text-gray-400">
                No custom &ldquo;View&rdquo; groups yet. Click{" "}
                <strong className="text-white">Load Defaults</strong> to start from
                the built-in list or{" "}
                <strong className="text-white">+ Add Group</strong> to create your own.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {detailGroups.map((group, idx) => (
                  <div
                    key={`detail-group-${idx}`}
                    className="rounded-xl border border-white/10 bg-[#11131A] p-3 space-y-2"
                  >
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        aria-label={`Group ${idx + 1} title`}
                        value={group.title}
                        onChange={(e) =>
                          setDetailGroups((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Group title (e.g., Authentication & Security)"
                        className="flex-1 min-w-0 rounded-lg border border-white/10 bg-[#0B0C10] px-2.5 py-1.5 text-xs font-semibold text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={idx === 0}
                        aria-label={`Move group ${idx + 1} up`}
                        onClick={() =>
                          setDetailGroups((prev) => {
                            if (idx === 0) return prev;
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="p-1.5 rounded-lg border border-white/10 text-gray-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === detailGroups.length - 1}
                        aria-label={`Move group ${idx + 1} down`}
                        onClick={() =>
                          setDetailGroups((prev) => {
                            if (idx >= prev.length - 1) return prev;
                            const next = [...prev];
                            [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
                            return next;
                          })
                        }
                        className="p-1.5 rounded-lg border border-white/10 text-gray-300 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3 h-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete group ${idx + 1}`}
                        onClick={() =>
                          setDetailGroups((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                    <textarea
                      rows={5}
                      aria-label={`Group ${idx + 1} items (one per line)`}
                      value={group.itemsText}
                      onChange={(e) =>
                        setDetailGroups((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, itemsText: e.target.value } : item
                          )
                        )
                      }
                      placeholder={"One service/item per line...\nFirebase Authentication\nGoogle OAuth"}
                      className="w-full rounded-lg border border-white/10 bg-[#0B0C10] px-2.5 py-2 text-xs text-gray-100 placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                ))}
              </div>
            )}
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
                        {(() => {
                          const servicePhotos = collectServiceImages(svc);
                          const thumbUrl = servicePhotos[0];
                          if (!thumbUrl || !isImageMediaUrl(thumbUrl, "image")) {
                            return null;
                          }
                          return (
                            <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#06070A]">
                              <AutoResizeImage
                                src={thumbUrl}
                                alt={svc.title}
                                caption={svc.tagline}
                                gallery={servicePhotos.map((u, idx) => ({
                                  url: u,
                                  title: svc.title,
                                  caption:
                                    servicePhotos.length > 1
                                      ? `${svc.category} · Photo ${idx + 1} of ${servicePhotos.length}`
                                      : svc.tagline,
                                }))}
                                fitMode="fluid"
                                containerClassName="w-full"
                                imgClassName="max-h-36"
                                expandButtonPosition="top-right"
                              />
                              {servicePhotos.length > 1 && (
                                <span className="pointer-events-none absolute left-2 bottom-2 rounded-full bg-black/80 border border-white/15 px-2 py-0.5 text-[10px] font-medium text-white">
                                  {servicePhotos.length} Photos
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                        <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#11131A] p-0.5">
                          {(["standard", "tall", "wide"] as BentoSpan[]).map((span) => {
                            const active = getDraftSpan(svc) === span;
                            const label =
                              span === "tall" ? "Tall" : span === "wide" ? "Wide" : "Std";
                            return (
                              <button
                                key={span}
                                type="button"
                                disabled={savingLayout}
                                onClick={() => stageSpanChange(svc, span)}
                                className={`px-2 py-0.5 rounded text-[10px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                                  active
                                    ? "bg-violet-600 text-white"
                                    : "text-gray-400 hover:text-white hover:bg-white/[0.06]"
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[10px] font-mono text-gray-400">
                            #{getDraftOrder(svc)}
                          </span>
                          <button
                            type="button"
                            disabled={savingLayout}
                            aria-label={`Move ${svc.title} up`}
                            title="Move earlier in preview"
                            onClick={() => stageMoveOrder(svc, -1)}
                            className="p-1 rounded-md border border-white/10 bg-[#11131A] text-gray-300 hover:text-white hover:border-violet-500/40 transition cursor-pointer disabled:opacity-40"
                          >
                            <ArrowUp className="w-3 h-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={savingLayout}
                            aria-label={`Move ${svc.title} down`}
                            title="Move later in preview"
                            onClick={() => stageMoveOrder(svc, 1)}
                            className="p-1 rounded-md border border-white/10 bg-[#11131A] text-gray-300 hover:text-white hover:border-violet-500/40 transition cursor-pointer disabled:opacity-40"
                          >
                            <ArrowDown className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                        <span className="text-[11px] sm:text-xs text-gray-400 truncate">
                          {svc.startingPrice || "Custom"} ·{" "}
                          {svc.deliverables?.length || 0} deliverables ·{" "}
                          {collectServiceImages(svc).length} photos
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
