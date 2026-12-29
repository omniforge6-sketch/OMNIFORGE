"use client";

import { useMemo, useState } from "react";
import {
  BellRing,
  Box,
  CheckCircle2,
  Edit3,
  FolderKanban,
  Layers,
  Package,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { authFetch } from "@/lib/api-client";
import { getCatalogApprovalState, isApprovedPublishedItem } from "@/lib/catalog-approval";
import { isImageMediaUrl } from "@/lib/image-resize";
import { usePendingUploads } from "@/lib/pending-uploads";
import { collectServiceImages } from "@/lib/validation-core";
import type {
  AdminNotificationItem,
  CatalogApprovalStatus,
  ProductAvailability,
  ProductItem,
  ProjectItem,
  ProjectStatus,
  ServiceItem,
} from "@/types/domain";

interface AdminApprovalsManagerProps {
  services: ServiceItem[];
  products: ProductItem[];
  projects: ProjectItem[];
  notifications: AdminNotificationItem[];
  onRefresh: () => Promise<void>;
}

type QueueFilter =
  | "pending"
  | "service"
  | "product"
  | "project"
  | "approved"
  | "rejected"
  | "all";

interface UnifiedSubmission {
  entryType: "service" | "product" | "project";
  id: string;
  title: string;
  category: string;
  summary: string;
  description: string;
  submittedByName: string;
  submittedByEmail: string;
  reviewNote?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  createdAt: string;
  approvalState: CatalogApprovalStatus;
  published: boolean;
  metaChips: string[];
  rawService?: ServiceItem;
  rawProduct?: ProductItem;
  rawProject?: ProjectItem;
}

export function AdminApprovalsManager({
  services,
  products,
  projects,
  notifications,
  onRefresh,
}: AdminApprovalsManagerProps) {
  const [filter, setFilter] = useState<QueueFilter>("pending");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [notifyClientsOnApprove, setNotifyClientsOnApprove] = useState(false);
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();

  // Unified inline edit draft for Service, Product, or Project
  const [editDraft, setEditDraft] = useState<{
    entryType: "service" | "product" | "project";
    id: string;
    title: string;
    category: string;
    summaryOrTagline: string;
    description: string;
    price: string;
    turnaround: string;
    sku: string;
    availability: ProductAvailability;
    linesText: string;
    tagsText: string;
    liveUrl: string;
    mediaUrl: string;
    mediaType: "image" | "video";
    images: string[];
    model3dUrl: string;
    order: number;
    status: ProjectStatus;
  } | null>(null);

  const items = useMemo<UnifiedSubmission[]>(() => {
    const svcEntries: UnifiedSubmission[] = services
      .filter(
        (s) =>
          s.approvalStatus !== undefined ||
          Boolean(s.submittedByEmail) ||
          s.submittedByRole === "member"
      )
      .map((s) => ({
        entryType: "service",
        id: s.id,
        title: s.title,
        category: s.category,
        summary: s.tagline,
        description: s.description || "",
        submittedByName: s.submittedByName || s.submittedByEmail || s.createdBy || "Member",
        submittedByEmail: s.submittedByEmail || s.createdBy || "",
        reviewNote: s.reviewNote,
        reviewedByEmail: s.reviewedByEmail,
        reviewedAt: s.reviewedAt,
        createdAt: s.updatedAt || s.createdAt,
        approvalState: getCatalogApprovalState(s),
        published: isApprovedPublishedItem(s),
        metaChips: [
          s.startingPrice || "Custom Quote",
          s.turnaround || "2–4 weeks",
          `${collectServiceImages(s).length} photos`,
          `${s.deliverables?.length || 0} deliverables`,
        ],
        rawService: s,
      }));

    const prodEntries: UnifiedSubmission[] = products
      .filter(
        (p) =>
          p.approvalStatus !== undefined ||
          Boolean(p.submittedByEmail) ||
          p.submittedByRole === "member"
      )
      .map((p) => ({
        entryType: "product",
        id: p.id,
        title: p.name,
        category: p.category,
        summary: p.tagline,
        description: p.description || "",
        submittedByName: p.submittedByName || p.submittedByEmail || p.createdBy || "Member",
        submittedByEmail: p.submittedByEmail || p.createdBy || "",
        reviewNote: p.reviewNote,
        reviewedByEmail: p.reviewedByEmail,
        reviewedAt: p.reviewedAt,
        createdAt: p.updatedAt || p.createdAt,
        approvalState: getCatalogApprovalState(p),
        published: isApprovedPublishedItem(p),
        metaChips: [
          p.price || "Enterprise Quote",
          `${p.images?.length || 0} photos`,
          p.model3dUrl ? "3D Asset" : "No 3D asset",
          `${p.specs?.length || 0} specs`,
        ],
        rawProduct: p,
      }));

    const projEntries: UnifiedSubmission[] = projects
      .filter(
        (p) =>
          p.approvalStatus !== undefined ||
          Boolean(p.submittedByEmail) ||
          p.submittedByRole === "member"
      )
      .map((p) => ({
        entryType: "project",
        id: p.id,
        title: p.title,
        category: p.category,
        summary: p.summary,
        description: p.description || "",
        submittedByName: p.submittedByName || p.submittedByEmail || p.createdBy || "Member",
        submittedByEmail: p.submittedByEmail || p.createdBy || "",
        reviewNote: p.reviewNote,
        reviewedByEmail: p.reviewedByEmail,
        reviewedAt: p.reviewedAt,
        createdAt: p.updatedAt || p.createdAt,
        approvalState: getCatalogApprovalState(p),
        published: isApprovedPublishedItem(p),
        metaChips: [
          `${p.media?.length || 0} media`,
          `${p.tags?.length || 0} keywords/tags`,
          (p.status || "completed").replace("_", " "),
        ],
        rawProject: p,
      }));

    return [...svcEntries, ...prodEntries, ...projEntries].sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }, [services, products, projects]);

  const filtered = useMemo(() => {
    if (filter === "all") return items;
    if (filter === "pending" || filter === "approved" || filter === "rejected") {
      return items.filter((item) => item.approvalState === filter);
    }
    return items.filter((item) => item.entryType === filter);
  }, [items, filter]);

  const unreadNotifications = notifications.filter((n) => n.status === "unread");

  function openEditor(item: UnifiedSubmission) {
    const key = `${item.entryType}:${item.id}`;
    clearAll();
    if (editingKey === key) {
      setEditingKey(null);
      setEditDraft(null);
      return;
    }

    setNotifyClientsOnApprove(false);
    setEditingKey(key);
    setError("");

    if (item.entryType === "service" && item.rawService) {
      const s = item.rawService;
      setEditDraft({
        entryType: "service",
        id: s.id,
        title: s.title,
        category: s.category,
        summaryOrTagline: s.tagline,
        description: s.description || "",
        price: s.startingPrice || "",
        turnaround: s.turnaround || "",
        sku: "",
        availability: "enterprise_quote",
        linesText: (s.deliverables || []).join("\n"),
        tagsText: "",
        liveUrl: "",
        mediaUrl: s.mediaUrl || "",
        mediaType: s.mediaType === "video" ? "video" : "image",
        images: collectServiceImages(s),
        model3dUrl: "",
        order: s.order ?? 1,
        status: "completed",
      });
    } else if (item.entryType === "product" && item.rawProduct) {
      const p = item.rawProduct;
      setEditDraft({
        entryType: "product",
        id: p.id,
        title: p.name,
        category: p.category,
        summaryOrTagline: p.tagline,
        description: p.description || "",
        price: p.price || "",
        turnaround: "",
        sku: p.sku || "",
        availability: p.availability || "enterprise_quote",
        linesText: (p.specs || []).join("\n"),
        tagsText: "",
        liveUrl: "",
        mediaUrl: p.images?.[0] || "",
        mediaType: "image",
        images: p.images || [],
        model3dUrl: p.model3dUrl || "",
        order: p.order ?? 1,
        status: "completed",
      });
    } else if (item.entryType === "project" && item.rawProject) {
      const pr = item.rawProject;
      setEditDraft({
        entryType: "project",
        id: pr.id,
        title: pr.title,
        category: pr.category,
        summaryOrTagline: pr.summary,
        description: pr.description || "",
        price: "",
        turnaround: "",
        sku: "",
        availability: "enterprise_quote",
        linesText: "",
        tagsText: (pr.tags || []).join(", "),
        liveUrl: pr.liveUrl || "",
        mediaUrl: pr.media?.[0]?.url || "",
        mediaType: pr.media?.[0]?.type === "video" ? "video" : "image",
        images: [],
        model3dUrl: "",
        order: 1,
        status: pr.status || "completed",
      });
    }
  }

  function getEndpoint(entryType: "service" | "product" | "project", id: string) {
    if (entryType === "service") return `/api/services/${id}`;
    if (entryType === "product") return `/api/products/${id}`;
    return `/api/projects/${id}`;
  }

  async function runQuickDecision(
    item: UnifiedSubmission,
    action: "approve" | "reject"
  ) {
    const key = `${item.entryType}:${item.id}`;
    setBusyKey(key);
    setBanner("");
    setError("");

    try {
      const note =
        noteDrafts[key] !== undefined
          ? noteDrafts[key]
          : item.reviewNote || "";

      const res = await authFetch(getEndpoint(item.entryType, item.id), {
        method: "PATCH",
        body: JSON.stringify({
          approvalAction: action,
          reviewNote: note,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update submission.");

      setBanner(
        action === "approve"
          ? `Approved & published "${item.title}" directly to the live website!`
          : `Returned "${item.title}" to member for revisions (kept hidden from public website).`
      );
      if (editingKey === key) {
        setEditingKey(null);
        setEditDraft(null);
      }
      await onRefresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to process approval action."
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSaveEdits(publishAndApprove: boolean) {
    if (!editDraft) return;
    const key = `${editDraft.entryType}:${editDraft.id}`;
    setBusyKey(key);
    setBanner("");
    setError("");

    try {
      const title = editDraft.title.trim();
      const category = editDraft.category.trim();
      const summary = editDraft.summaryOrTagline.trim();
      if (!title || !category || !summary) {
        throw new Error("Title, category, and tagline/summary cannot be empty.");
      }

      const reviewNote = noteDrafts[key];
      const uploadSession = await commitUploads([
        editDraft.mediaUrl.trim(),
        ...editDraft.images,
      ]);

      try {
        const resolvedMediaUrl = uploadSession.resolveUrl(editDraft.mediaUrl.trim());
        const resolvedImages = Array.from(
          new Set(editDraft.images.map((u) => uploadSession.resolveUrl(u)).filter(Boolean))
        ).slice(0, 15);
        const imagePublicIds = editDraft.images
          .map((orig) => uploadSession.getPublicId(orig))
          .filter((p): p is string => Boolean(p));

        let payload: Record<string, unknown> = {};

        if (editDraft.entryType === "service") {
          const mergedMediaUrl = resolvedMediaUrl || resolvedImages[0] || "";
          const mediaPid = uploadSession.getPublicId(editDraft.mediaUrl.trim() || editDraft.images[0] || "");
          payload = {
            title,
            category,
            tagline: summary,
            description: editDraft.description.trim() || summary,
            startingPrice: editDraft.price.trim(),
            turnaround: editDraft.turnaround.trim(),
            deliverables: editDraft.linesText
              .split("\n")
              .map((l) => l.trim())
              .filter(Boolean),
            mediaUrl: mergedMediaUrl,
            ...(mediaPid ? { mediaPublicId: mediaPid } : {}),
            mediaType: editDraft.mediaUrl.trim() ? editDraft.mediaType : "image",
            images: resolvedImages,
            ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
            order: editDraft.order,
            ...(publishAndApprove
              ? {
                  approvalAction: "approve",
                  notifyClients: notifyClientsOnApprove,
                }
              : { published: false }),
            ...(reviewNote !== undefined ? { reviewNote } : {}),
          };
        } else if (editDraft.entryType === "product") {
          const updatedImages =
            resolvedImages.length > 0
              ? resolvedImages
              : resolvedMediaUrl
                ? [resolvedMediaUrl]
                : [];

          payload = {
            name: title,
            category,
            tagline: summary,
            description: editDraft.description.trim() || summary,
            price: editDraft.price.trim(),
            sku: editDraft.sku.trim(),
            availability: editDraft.availability,
            specs: editDraft.linesText
              .split("\n")
              .map((l) => l.trim())
              .filter(Boolean),
            images: updatedImages,
            ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
            model3dUrl: editDraft.model3dUrl.trim(),
            order: editDraft.order,
            ...(publishAndApprove
              ? { approvalAction: "approve" }
              : { published: false }),
            ...(reviewNote !== undefined ? { reviewNote } : {}),
          };
        } else {
          const existingMedia =
            items.find((i) => i.entryType === "project" && i.id === editDraft.id)
              ?.rawProject?.media || [];
          const newMediaPid = uploadSession.getPublicId(editDraft.mediaUrl.trim());
          const updatedMedia = resolvedMediaUrl
            ? [
                {
                  url: resolvedMediaUrl,
                  ...(newMediaPid ? { publicId: newMediaPid } : {}),
                  type: editDraft.mediaType,
                },
                ...existingMedia.filter((m) => m.url !== resolvedMediaUrl),
              ]
            : existingMedia;

          payload = {
            title,
            category,
            summary,
            description: editDraft.description.trim() || summary,
            tags: editDraft.tagsText
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
            liveUrl: editDraft.liveUrl.trim(),
            media: updatedMedia,
            status: editDraft.status,
            ...(publishAndApprove
              ? { approvalAction: "approve" }
              : { published: false }),
            ...(reviewNote !== undefined ? { reviewNote } : {}),
          };
        }

        const res = await authFetch(
          getEndpoint(editDraft.entryType, editDraft.id),
          {
            method: "PATCH",
            body: JSON.stringify(payload),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to save edits.");

        uploadSession.commitCleanup();
        setBanner(
          publishAndApprove
            ? `Edited "${title}" and approved live on website!`
            : `Saved draft edits for "${title}" (still pending until you approve).`
        );
        setEditingKey(null);
        setEditDraft(null);
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save edits.");
    } finally {
      setBusyKey(null);
    }
  }

  async function markAllNotificationsRead() {
    try {
      await authFetch("/api/admin/notifications", {
        method: "PATCH",
        body: JSON.stringify({ action: "mark_all_read" }),
      });
      await onRefresh();
    } catch {
      // Non-fatal
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F7F8F8] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-violet-400" aria-hidden="true" />
            Member Submissions &amp; Website Approvals
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Review Services, Products, and Projects submitted by Members. Edit
            spelling, keywords, pricing, or media first, then approve to publish live.
          </p>
        </div>

        {unreadNotifications.length > 0 && (
          <Button
            variant="secondary"
            size="xs"
            onClick={() => void markAllNotificationsRead()}
          >
            <BellRing className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
            Mark {unreadNotifications.length} Alert
            {unreadNotifications.length === 1 ? "" : "s"} Read
          </Button>
        )}
      </div>

      {/* Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: "pending", label: "Pending Approval" },
            { id: "service", label: "Services" },
            { id: "product", label: "Products" },
            { id: "project", label: "Projects" },
            { id: "approved", label: "Live Approved" },
            { id: "rejected", label: "Rejected" },
            { id: "all", label: "All Submissions" },
          ] as Array<{ id: QueueFilter; label: string }>
        ).map((pill) => {
          const count =
            pill.id === "all"
              ? items.length
              : pill.id === "pending" ||
                  pill.id === "approved" ||
                  pill.id === "rejected"
                ? items.filter((i) => i.approvalState === pill.id).length
                : items.filter((i) => i.entryType === pill.id).length;

          return (
            <Button
              key={pill.id}
              variant={filter === pill.id ? "primary" : "secondary"}
              size="xs"
              onClick={() => setFilter(pill.id)}
            >
              {pill.label} ({count})
            </Button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {banner && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {banner}
          </span>
          <button
            type="button"
            onClick={() => setBanner("")}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#23252A] bg-[#0F1014] p-10 text-center text-sm text-gray-400">
          No member submissions in this view.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const key = `${item.entryType}:${item.id}`;
            const isBusy = busyKey === key;
            const isEditing = editingKey === key && editDraft;
            const Icon =
              item.entryType === "service"
                ? Layers
                : item.entryType === "product"
                  ? Package
                  : FolderKanban;

            return (
              <div
                key={key}
                className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/35 bg-violet-600/15 px-2.5 py-0.5 text-[10px] font-mono uppercase text-violet-200">
                        <Icon className="w-3 h-3" aria-hidden="true" />
                        {item.entryType}
                      </span>
                      <span className="text-[11px] text-gray-400">
                        {item.category}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${
                          item.approvalState === "approved"
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                            : item.approvalState === "rejected"
                              ? "border-rose-500/40 bg-rose-500/15 text-rose-200"
                              : "border-amber-500/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        {item.approvalState === "approved"
                          ? "Live Approved"
                          : item.approvalState === "rejected"
                            ? "Rejected"
                            : "Pending Admin Approval"}
                      </span>
                    </div>

                    <h3 className="font-display text-lg font-bold text-[#F7F8F8]">
                      {item.title}
                    </h3>
                    <p className="text-xs text-gray-400">
                      Submitted by{" "}
                      <span className="text-cyan-300 font-medium">
                        {item.submittedByName}
                      </span>
                      {item.submittedByEmail ? ` (${item.submittedByEmail})` : ""} ·{" "}
                      {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => openEditor(item)}
                    >
                      <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                      {isEditing ? "Close Editor" : "Edit Details"}
                    </Button>

                    {!item.published && (
                      <Button
                        variant="success"
                        size="xs"
                        loading={isBusy}
                        onClick={() => void runQuickDecision(item, "approve")}
                      >
                        {!isBusy && (
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        Approve &amp; Publish Live
                      </Button>
                    )}

                    {item.approvalState !== "rejected" && (
                      <Button
                        variant="destructive"
                        size="xs"
                        disabled={isBusy}
                        onClick={() => void runQuickDecision(item, "reject")}
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Reject
                      </Button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-white/[0.06] bg-[#08090C] p-3.5 space-y-2">
                  <p className="text-xs sm:text-sm font-medium text-white">
                    {item.summary}
                  </p>
                  {item.description && item.description !== item.summary && (
                    <p className="text-xs text-gray-400 whitespace-pre-wrap">
                      {item.description}
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {item.metaChips.map((chip) => (
                      <span
                        key={chip}
                        className="rounded-md border border-white/10 bg-[#11131A] px-2 py-0.5 text-[11px] text-gray-300"
                      >
                        {chip}
                      </span>
                    ))}
                  </div>
                  {(() => {
                    const previewItems =
                      item.entryType === "service" && item.rawService
                        ? collectServiceImages(item.rawService)
                            .filter((u) => isImageMediaUrl(u, "image"))
                            .map((url, idx, arr) => ({
                              url,
                              title: item.title,
                              caption:
                                arr.length > 1
                                  ? `Photo ${idx + 1} · ${item.category}`
                                  : item.summary,
                            }))
                        : item.entryType === "product" && item.rawProduct?.images?.length
                          ? item.rawProduct.images
                              .filter((u) => isImageMediaUrl(u, "image"))
                              .map((url, idx) => ({
                                url,
                                title: item.title,
                                caption: `Image ${idx + 1} · ${item.category}`,
                              }))
                          : item.entryType === "project" && item.rawProject?.media?.length
                            ? item.rawProject.media
                                .filter((m) => isImageMediaUrl(m.url, m.type))
                                .map((m, idx) => ({
                                  url: m.url,
                                  title: item.title,
                                  caption: m.caption || `Media ${idx + 1}`,
                                }))
                            : [];
                    if (previewItems.length === 0) return null;
                    return (
                      <div className="flex flex-wrap gap-2.5 pt-2">
                        {previewItems.map((preview, idx) => (
                          <div
                            key={`${preview.url}-${idx}`}
                            className="w-40 sm:w-48 overflow-hidden rounded-xl border border-white/10 bg-[#06070A]"
                          >
                            <AutoResizeImage
                              src={preview.url}
                              alt={preview.title || item.title}
                              caption={preview.caption}
                              gallery={previewItems}
                              galleryIndex={idx}
                              fitMode="fluid"
                              containerClassName="w-full"
                              imgClassName="max-h-32"
                              expandButtonPosition="top-right"
                            />
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Inline Editor: Edit Spelling, Keywords, Details & Publish Direct */}
                {isEditing && editDraft && (
                  <div className="rounded-2xl border border-violet-500/35 bg-[#08090C] p-4 sm:p-5 space-y-4">
                    <p className="text-xs font-semibold text-violet-200 uppercase tracking-wider">
                      Admin Editor — Refine Spelling, Keywords &amp; Details Before
                      Publishing
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs text-gray-300 mb-1">
                          {editDraft.entryType === "product" ? "Product Name" : "Title"} *
                        </label>
                        <input
                          type="text"
                          value={editDraft.title}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, title: e.target.value })
                          }
                          className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-gray-300 mb-1">
                          Category *
                        </label>
                        <input
                          type="text"
                          value={editDraft.category}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, category: e.target.value })
                          }
                          className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs text-gray-300 mb-1">
                        {editDraft.entryType === "project" ? "Summary" : "Tagline"} *
                      </label>
                      <input
                        type="text"
                        value={editDraft.summaryOrTagline}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            summaryOrTagline: e.target.value,
                          })
                        }
                        className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs text-gray-300 mb-1">
                        Description &amp; Keywords
                      </label>
                      <textarea
                        rows={3}
                        value={editDraft.description}
                        onChange={(e) =>
                          setEditDraft({ ...editDraft, description: e.target.value })
                        }
                        className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                      />
                    </div>

                    {editDraft.entryType === "service" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Starting Price
                          </label>
                          <input
                            type="text"
                            value={editDraft.price}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, price: e.target.value })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Turnaround
                          </label>
                          <input
                            type="text"
                            value={editDraft.turnaround}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                turnaround: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Display Order
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={editDraft.order}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                order: Number(e.target.value) || 0,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs text-gray-300 mb-1">
                            Deliverables (one per line)
                          </label>
                          <textarea
                            rows={2}
                            value={editDraft.linesText}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                linesText: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                      </div>
                    )}

                    {editDraft.entryType === "product" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Price
                          </label>
                          <input
                            type="text"
                            value={editDraft.price}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, price: e.target.value })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            SKU
                          </label>
                          <input
                            type="text"
                            value={editDraft.sku}
                            onChange={(e) =>
                              setEditDraft({ ...editDraft, sku: e.target.value })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Availability
                          </label>
                          <select
                            value={editDraft.availability}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                availability: e.target.value as ProductAvailability,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          >
                            <option value="enterprise_quote">Enterprise Quote</option>
                            <option value="made_to_order">Made to Order</option>
                            <option value="in_stock">In Stock</option>
                          </select>
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs text-gray-300 mb-1">
                            Technical Specs / Probe Depth / Dimensions (one per line)
                          </label>
                          <textarea
                            rows={2}
                            value={editDraft.linesText}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                linesText: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-xs text-gray-300 mb-1 flex items-center gap-1.5">
                            <Box className="w-3.5 h-3.5 text-violet-400" aria-hidden="true" />
                            3D Model URL (.glb / .gltf / .obj)
                          </label>
                          <input
                            type="text"
                            value={editDraft.model3dUrl}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                model3dUrl: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                      </div>
                    )}

                    {editDraft.entryType === "project" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Tags / Keywords (comma-separated)
                          </label>
                          <input
                            type="text"
                            value={editDraft.tagsText}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                tagsText: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-gray-300 mb-1">
                            Live Demo URL
                          </label>
                          <input
                            type="url"
                            value={editDraft.liveUrl}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                liveUrl: e.target.value,
                              })
                            }
                            className="w-full rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                          />
                        </div>
                      </div>
                    )}

                    {/* Primary Media + Multi-Photo Gallery Editor */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editDraft.mediaUrl}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, mediaUrl: e.target.value })
                          }
                          placeholder="Primary media image/video URL..."
                          className="flex-1 min-w-[180px] rounded-xl border border-[#23252A] bg-[#0F1014] px-3 py-2 text-xs text-white"
                        />
                        <CloudinaryUploadButton
                          folder={
                            editDraft.entryType === "service"
                              ? "services"
                              : editDraft.entryType === "product"
                                ? "products"
                                : "projects"
                          }
                          multiple={editDraft.entryType !== "project"}
                          accept={editDraft.entryType === "product" ? "image/*" : "image/*,video/*"}
                          label={
                            editDraft.entryType === "project"
                              ? "Select Media"
                              : "Select Photo(s)"
                          }
                          onQueueFiles={queueFiles}
                          onQueued={(items) =>
                            setEditDraft((prev) => {
                              if (!prev || items.length === 0) return prev;
                              if (prev.entryType === "project") {
                                const first = items[0];
                                if (prev.mediaUrl.startsWith("blob:")) {
                                  discardPreview(prev.mediaUrl);
                                }
                                return {
                                  ...prev,
                                  mediaUrl: first.previewUrl,
                                  mediaType:
                                    first.resourceType === "video" ? "video" : "image",
                                };
                              }
                              const imageUrls = items
                                .filter((it) => it.resourceType !== "video")
                                .map((it) => it.previewUrl)
                                .filter((u) => !prev.images.includes(u));
                              const firstItem = items[0];
                              const nextImages = [...prev.images, ...imageUrls].slice(0, 15);
                              return {
                                ...prev,
                                mediaUrl:
                                  !prev.mediaUrl || firstItem.resourceType === "video"
                                    ? firstItem.previewUrl
                                    : prev.mediaUrl,
                                mediaType:
                                  firstItem.resourceType === "video"
                                    ? "video"
                                    : prev.mediaUrl
                                      ? prev.mediaType
                                      : "image",
                                images: nextImages,
                              };
                            })
                          }
                        />
                      </div>

                      {editDraft.entryType !== "project" && editDraft.images.length > 0 && (
                        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                          {editDraft.images.map((imgUrl, idx) => (
                            <div
                              key={`${imgUrl}-${idx}`}
                              className="relative rounded-lg border border-white/10 overflow-hidden aspect-square bg-[#06070A]"
                            >
                              <AutoResizeImage
                                src={imgUrl}
                                alt={`${editDraft.title || "Item"} ${idx + 1}`}
                                gallery={editDraft.images.map((u, i) => ({
                                  url: u,
                                  title: editDraft.title,
                                  caption: `Photo ${i + 1}`,
                                }))}
                                galleryIndex={idx}
                                fitMode="contain"
                                containerClassName="w-full h-full"
                                expandButtonPosition="bottom-right"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  discardPreview(imgUrl);
                                  setEditDraft((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          images: prev.images.filter((_, i) => i !== idx),
                                          mediaUrl:
                                            prev.mediaUrl === imgUrl
                                              ? prev.images.filter((_, i) => i !== idx)[0] || ""
                                              : prev.mediaUrl,
                                        }
                                      : null
                                  );
                                }}
                                aria-label={`Remove photo ${idx + 1}`}
                                className="absolute top-1 right-1 z-20 p-0.5 rounded bg-black/75 text-rose-300 hover:text-white cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {editDraft.entryType === "service" && (
                      <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={notifyClientsOnApprove}
                          onChange={(e) =>
                            setNotifyClientsOnApprove(e.target.checked)
                          }
                          className="rounded border-white/20 bg-[#0F1014] text-violet-600"
                        />
                        Email active clients about this newly approved service upon publish
                      </label>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
                      <Button
                        variant="secondary"
                        size="xs"
                        loading={isBusy}
                        onClick={() => void handleSaveEdits(false)}
                      >
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                        Save Draft Only
                      </Button>
                      <Button
                        variant="primary"
                        size="xs"
                        loading={isBusy}
                        onClick={() => void handleSaveEdits(true)}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit &amp; Approve Live on Website
                      </Button>
                    </div>
                  </div>
                )}

                {/* Admin Note Input for Approval/Rejection */}
                <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <input
                    type="text"
                    aria-label={`Review note for ${item.title}`}
                    value={
                      noteDrafts[key] !== undefined
                        ? noteDrafts[key]
                        : item.reviewNote || ""
                    }
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({
                        ...prev,
                        [key]: e.target.value,
                      }))
                    }
                    placeholder="Optional admin feedback note to member (especially if rejecting for edits)..."
                    className="flex-1 rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
