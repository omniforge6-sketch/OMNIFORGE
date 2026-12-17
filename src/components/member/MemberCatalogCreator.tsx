"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertCircle,
  Box,
  CheckCircle2,
  Clock,
  Edit3,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Plus,
  Send,
  ShieldAlert,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { AVAILABLE_SERVICE_ICONS, ServiceIcon } from "@/components/ServiceIcon";
import { authFetch } from "@/lib/api-client";
import { getCatalogApprovalState } from "@/lib/catalog-approval";
import { isImageMediaUrl } from "@/lib/image-resize";
import type {
  BentoSpan,
  CatalogApprovalStatus,
  ProductAvailability,
  ProductItem,
  ProjectItem,
  ProjectMediaItem,
  ProjectStatus,
  ServiceItem,
} from "@/types/domain";

const Product3DViewer = dynamic(
  () => import("@/components/Product3DViewer").then((mod) => mod.Product3DViewer),
  {
    ssr: false,
    loading: () => (
      <div className="h-56 w-full rounded-2xl border border-violet-500/30 bg-[#0B0C10] flex flex-col items-center justify-center gap-2 text-xs text-gray-300">
        <Loader2 className="w-5 h-5 animate-spin text-violet-400" aria-hidden="true" />
        <span>Loading 3D preview engine...</span>
      </div>
    ),
  }
);

type SubmissionKind = "service" | "product" | "project";
type ApprovalFilter = "all" | "pending" | "approved" | "rejected";

interface MemberCatalogCreatorProps {
  userEmail: string;
  services: ServiceItem[];
  products: ProductItem[];
  projects: ProjectItem[];
  onSubmitted: () => Promise<void>;
}

const SERVICE_CATEGORY_PRESETS = [
  "IoT Solutions",
  "Web Development",
  "Video Editing",
  "Room Decoration",
  "AI & Automation",
];

const PRODUCT_CATEGORY_PRESETS = [
  "Enterprise Hardware",
  "IoT Devices",
  "Smart Displays",
  "Digital Kits",
  "Studio Gear",
];

function isValidHttpInput(raw: string, allowRelative = false): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (allowRelative && trimmed.startsWith("/")) return !trimmed.startsWith("//");
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function resolveApprovalBadge(item: {
  published?: boolean;
  approvalStatus?: CatalogApprovalStatus;
}): { label: string; tone: string; filterKey: ApprovalFilter } {
  const state = getCatalogApprovalState(item);
  if (state === "approved") {
    return {
      label: "Approved & Live",
      tone: "border-emerald-500/40 bg-emerald-500/15 text-emerald-200",
      filterKey: "approved",
    };
  }
  if (state === "rejected") {
    return {
      label: "Changes Requested",
      tone: "border-rose-500/40 bg-rose-500/15 text-rose-200",
      filterKey: "rejected",
    };
  }
  return {
    label: "Pending Admin Approval",
    tone: "border-amber-500/40 bg-amber-500/15 text-amber-200",
    filterKey: "pending",
  };
}

export function MemberCatalogCreator({
  userEmail,
  services,
  products,
  projects,
  onSubmitted,
}: MemberCatalogCreatorProps) {
  const formAnchorRef = useRef<HTMLDivElement>(null);
  const [kind, setKind] = useState<SubmissionKind>("service");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [listFilter, setListFilter] = useState<ApprovalFilter>("all");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Service Form State
  const [svcForm, setSvcForm] = useState({
    title: "",
    category: "IoT Solutions",
    tagline: "",
    description: "",
    icon: "Cpu",
    bentoSpan: "standard" as BentoSpan,
    deliverablesText: "",
    startingPrice: "$1,500+",
    turnaround: "2–4 weeks",
    mediaUrl: "",
    mediaType: "image" as "image" | "video",
  });

  // Product Form State
  const [prodForm, setProdForm] = useState({
    name: "",
    category: "Enterprise Hardware",
    sku: "",
    price: "$1,999",
    availability: "enterprise_quote" as ProductAvailability,
    tagline: "",
    description: "",
    images: [] as string[],
    manualImageUrl: "",
    model3dUrl: "",
    model3dFormat: "" as "" | "glb" | "gltf" | "obj" | "image3d",
    specsText: "",
  });

  // Project Form State
  const [projForm, setProjForm] = useState({
    title: "",
    serviceId: services[0]?.id || "",
    category: services[0]?.category || "Web Development",
    clientName: "",
    clientLogoUrl: "",
    summary: "",
    description: "",
    tagsText: "",
    liveUrl: "",
    status: "completed" as ProjectStatus,
    media: [] as ProjectMediaItem[],
    manualMediaUrl: "",
    manualMediaType: "image" as "image" | "video",
  });

  const [debouncedModelUrl, setDebouncedModelUrl] = useState("");

  useEffect(() => {
    const trimmed = prodForm.model3dUrl.trim();
    if (!trimmed || !isValidHttpInput(trimmed)) {
      setDebouncedModelUrl("");
      return;
    }
    const t = setTimeout(() => setDebouncedModelUrl(trimmed), 400);
    return () => clearTimeout(t);
  }, [prodForm.model3dUrl]);

  const normalizedEmail = userEmail.trim().toLowerCase();

  const mySubmissions = useMemo(() => {
    const isMine = (raw: { createdBy?: string; submittedByEmail?: string }) =>
      (raw.submittedByEmail || "").trim().toLowerCase() === normalizedEmail ||
      (raw.createdBy || "").trim().toLowerCase() === normalizedEmail;

    const svcEntries = services.filter(isMine).map((s) => ({
      entryType: "service" as const,
      id: s.id,
      title: s.title,
      category: s.category,
      summary: s.tagline,
      reviewNote: s.reviewNote,
      createdAt: s.updatedAt || s.createdAt,
      badge: resolveApprovalBadge(s),
      raw: s,
    }));

    const prodEntries = products.filter(isMine).map((p) => ({
      entryType: "product" as const,
      id: p.id,
      title: p.name,
      category: p.category,
      summary: p.tagline,
      reviewNote: p.reviewNote,
      createdAt: p.updatedAt || p.createdAt,
      badge: resolveApprovalBadge(p),
      raw: p,
    }));

    const projEntries = projects.filter(isMine).map((p) => ({
      entryType: "project" as const,
      id: p.id,
      title: p.title,
      category: p.category,
      summary: p.summary,
      reviewNote: p.reviewNote,
      createdAt: p.updatedAt || p.createdAt,
      badge: resolveApprovalBadge(p),
      raw: p,
    }));

    return [...svcEntries, ...prodEntries, ...projEntries].sort((a, b) =>
      String(b.createdAt || "").localeCompare(String(a.createdAt || ""))
    );
  }, [services, products, projects, normalizedEmail]);

  const filteredSubmissions = useMemo(() => {
    if (listFilter === "all") return mySubmissions;
    return mySubmissions.filter((item) => item.badge.filterKey === listFilter);
  }, [mySubmissions, listFilter]);

  function resetAllForms() {
    setEditingId(null);
    setSvcForm({
      title: "",
      category: "IoT Solutions",
      tagline: "",
      description: "",
      icon: "Cpu",
      bentoSpan: "standard",
      deliverablesText: "",
      startingPrice: "$1,500+",
      turnaround: "2–4 weeks",
      mediaUrl: "",
      mediaType: "image",
    });
    setProdForm({
      name: "",
      category: "Enterprise Hardware",
      sku: "",
      price: "$1,999",
      availability: "enterprise_quote",
      tagline: "",
      description: "",
      images: [],
      manualImageUrl: "",
      model3dUrl: "",
      model3dFormat: "",
      specsText: "",
    });
    setProjForm({
      title: "",
      serviceId: services[0]?.id || "",
      category: services[0]?.category || "Web Development",
      clientName: "",
      clientLogoUrl: "",
      summary: "",
      description: "",
      tagsText: "",
      liveUrl: "",
      status: "completed",
      media: [],
      manualMediaUrl: "",
      manualMediaType: "image",
    });
  }

  function startEditSubmission(item: (typeof mySubmissions)[number]) {
    setError("");
    setSuccessMsg("");
    setEditingId(item.id);
    setKind(item.entryType);

    if (item.entryType === "service") {
      const s = item.raw;
      setSvcForm({
        title: s.title,
        category: s.category,
        tagline: s.tagline,
        description: s.description || "",
        icon: s.icon || "Cpu",
        bentoSpan: s.bentoSpan || "standard",
        deliverablesText: (s.deliverables || []).join("\n"),
        startingPrice: s.startingPrice || "$1,500+",
        turnaround: s.turnaround || "2–4 weeks",
        mediaUrl: s.mediaUrl || "",
        mediaType: s.mediaType === "video" ? "video" : "image",
      });
    } else if (item.entryType === "product") {
      const p = item.raw;
      setProdForm({
        name: p.name,
        category: p.category,
        sku: p.sku || "",
        price: p.price || "$1,999",
        availability: p.availability || "enterprise_quote",
        tagline: p.tagline,
        description: p.description || "",
        images: p.images || [],
        manualImageUrl: "",
        model3dUrl: p.model3dUrl || "",
        model3dFormat: p.model3dFormat || "",
        specsText: (p.specs || []).join("\n"),
      });
    } else {
      const pr = item.raw;
      setProjForm({
        title: pr.title,
        serviceId: pr.serviceId || "",
        category: pr.category,
        clientName: pr.clientName || "",
        clientLogoUrl: pr.clientLogoUrl || "",
        summary: pr.summary,
        description: pr.description || "",
        tagsText: (pr.tags || []).join(", "),
        liveUrl: pr.liveUrl || "",
        status: pr.status || "completed",
        media: pr.media || [],
        manualMediaUrl: "",
        manualMediaType: "image",
      });
    }

    requestAnimationFrame(() =>
      formAnchorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  async function handleSubmitService(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      if (!svcForm.title.trim() || !svcForm.category.trim() || !svcForm.tagline.trim()) {
        throw new Error("Service title, category, and tagline are required.");
      }
      if (!isValidHttpInput(svcForm.mediaUrl, true)) {
        throw new Error("Media URL must be a valid http(s) URL.");
      }

      const payload = {
        title: svcForm.title.trim(),
        category: svcForm.category.trim(),
        tagline: svcForm.tagline.trim(),
        description: svcForm.description.trim() || svcForm.tagline.trim(),
        icon: svcForm.icon,
        bentoSpan: svcForm.bentoSpan,
        deliverables: svcForm.deliverablesText
          .split("\n")
          .map((d) => d.trim())
          .filter(Boolean),
        startingPrice: svcForm.startingPrice.trim(),
        turnaround: svcForm.turnaround.trim(),
        mediaUrl: svcForm.mediaUrl.trim(),
        mediaType: svcForm.mediaType,
      };

      const res = await authFetch(
        editingId ? `/api/services/${editingId}` : "/api/services",
        {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to submit service.");

      const emailNote = data.adminAlert?.emailSent
        ? " Direct email notification sent to Admin."
        : " In-app notification queued in Admin Control Center.";

      setSuccessMsg(
        `Service "${payload.title}" submitted for Admin verification (hidden from public site until Admin edits/approves).${emailNote}`
      );
      resetAllForms();
      await onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit service.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitProduct(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      if (!prodForm.name.trim() || !prodForm.category.trim() || !prodForm.tagline.trim()) {
        throw new Error("Product name, category, and tagline are required.");
      }
      if (prodForm.manualImageUrl.trim() && !isValidHttpInput(prodForm.manualImageUrl)) {
        throw new Error("Product image URL must be a valid http(s) URL.");
      }
      if (prodForm.model3dUrl.trim() && !isValidHttpInput(prodForm.model3dUrl)) {
        throw new Error("3D model URL must be a valid http(s) URL.");
      }

      const images = prodForm.manualImageUrl.trim()
        ? [...prodForm.images, prodForm.manualImageUrl.trim()]
        : prodForm.images;

      const payload = {
        name: prodForm.name.trim(),
        category: prodForm.category.trim(),
        sku: prodForm.sku.trim(),
        price: prodForm.price.trim(),
        availability: prodForm.availability,
        tagline: prodForm.tagline.trim(),
        description: prodForm.description.trim() || prodForm.tagline.trim(),
        images,
        model3dUrl: prodForm.model3dUrl.trim(),
        model3dFormat: prodForm.model3dFormat,
        specs: prodForm.specsText
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean),
      };

      const res = await authFetch(
        editingId ? `/api/products/${editingId}` : "/api/products",
        {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to submit product.");

      const emailNote = data.adminAlert?.emailSent
        ? " Direct email notification sent to Admin."
        : " In-app notification queued in Admin Control Center.";

      setSuccessMsg(
        `Product "${payload.name}" submitted for Admin verification (hidden from public site until Admin edits/approves).${emailNote}`
      );
      resetAllForms();
      await onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit product.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitProject(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccessMsg("");

    try {
      if (!projForm.title.trim() || !projForm.category.trim() || !projForm.summary.trim()) {
        throw new Error("Project title, category, and summary are required.");
      }
      if (
        !isValidHttpInput(projForm.clientLogoUrl, true) ||
        !isValidHttpInput(projForm.liveUrl) ||
        (projForm.manualMediaUrl.trim() && !isValidHttpInput(projForm.manualMediaUrl))
      ) {
        throw new Error("Logo, media, and demo URLs must be valid http(s) URLs.");
      }

      const media = projForm.manualMediaUrl.trim()
        ? [
            ...projForm.media,
            { url: projForm.manualMediaUrl.trim(), type: projForm.manualMediaType },
          ]
        : projForm.media;

      const payload = {
        title: projForm.title.trim(),
        serviceId: projForm.serviceId,
        category: projForm.category.trim(),
        clientName: projForm.clientName.trim(),
        clientLogoUrl: projForm.clientLogoUrl.trim(),
        summary: projForm.summary.trim(),
        description: projForm.description.trim() || projForm.summary.trim(),
        tags: projForm.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        liveUrl: projForm.liveUrl.trim(),
        status: projForm.status,
        media,
      };

      const res = await authFetch(
        editingId ? `/api/projects/${editingId}` : "/api/projects",
        {
          method: editingId ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to submit project.");

      const emailNote = data.adminAlert?.emailSent
        ? " Direct email notification sent to Admin."
        : " In-app notification queued in Admin Control Center.";

      setSuccessMsg(
        `Project "${payload.title}" submitted for Admin verification (hidden from public site until Admin edits/approves).${emailNote}`
      );
      resetAllForms();
      await onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit project.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div ref={formAnchorRef} className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F7F8F8]">
            Submit New Service, Product or Project
          </h2>
          <p className="text-xs sm:text-sm text-gray-400 mt-1">
            Add new catalog offerings for the studio. Submissions notify Admin
            immediately and remain hidden from Clients and the live website until
            Admin verifies, edits, and approves them.
          </p>
        </div>
      </div>

      {/* Two-Stage Approval Workflow Info */}
      <div className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 space-y-1">
          <p className="font-semibold text-amber-200 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
            1. Member Submits Draft
          </p>
          <p className="text-gray-400 text-[11px]">
            Saved safely as unpublished pending review. Nothing appears publicly yet.
          </p>
        </div>
        <div className="rounded-xl border border-violet-500/25 bg-violet-600/5 p-3 space-y-1">
          <p className="font-semibold text-violet-200 flex items-center gap-1.5">
            <Send className="w-3.5 h-3.5" aria-hidden="true" />
            2. Direct Admin Notification
          </p>
          <p className="text-gray-400 text-[11px]">
            Admins receive an immediate dashboard alert &amp; email notification to review.
          </p>
        </div>
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1">
          <p className="font-semibold text-emerald-200 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
            3. Admin Edits &amp; Approves
          </p>
          <p className="text-gray-400 text-[11px]">
            Admin refines keywords/spelling/specs and clicks Approve to publish live.
          </p>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {successMsg && (
        <div
          role="status"
          className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {successMsg}
          </span>
          <button
            type="button"
            onClick={() => setSuccessMsg("")}
            className="text-gray-300 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Segmented Entity Selector */}
      <div className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {[
              { id: "service" as const, label: "New Service", icon: Layers },
              { id: "product" as const, label: "New Product", icon: Package },
              { id: "project" as const, label: "New Project", icon: FolderKanban },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = kind === tab.id;
              return (
                <Button
                  key={tab.id}
                  variant={active ? "primary" : "secondary"}
                  size="sm"
                  disabled={Boolean(editingId && !active)}
                  onClick={() => {
                    if (!editingId) {
                      setKind(tab.id);
                      setError("");
                    }
                  }}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  {editingId && active ? `Editing ${tab.label}` : tab.label}
                </Button>
              );
            })}
          </div>

          {editingId && (
            <Button
              variant="ghost"
              size="xs"
              onClick={() => resetAllForms()}
            >
              Cancel Edit
            </Button>
          )}
        </div>

        {/* 1. SERVICE SUBMISSION FORM */}
        {kind === "service" && (
          <form onSubmit={handleSubmitService} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Service Title *
                </label>
                <input
                  required
                  type="text"
                  value={svcForm.title}
                  onChange={(e) => setSvcForm({ ...svcForm, title: e.target.value })}
                  placeholder="e.g., Smart Home Telemetry System"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Service Category *
                </label>
                <input
                  required
                  type="text"
                  value={svcForm.category}
                  onChange={(e) =>
                    setSvcForm({ ...svcForm, category: e.target.value })
                  }
                  placeholder="e.g., IoT Solutions"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {SERVICE_CATEGORY_PRESETS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setSvcForm({ ...svcForm, category: cat })}
                      className={`px-2 py-0.5 rounded-md text-[10px] border transition cursor-pointer ${
                        svcForm.category === cat
                          ? "border-violet-500 bg-violet-600/20 text-violet-200"
                          : "border-white/10 text-gray-400 hover:text-white"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">Tagline *</label>
              <input
                required
                type="text"
                value={svcForm.tagline}
                onChange={(e) => setSvcForm({ ...svcForm, tagline: e.target.value })}
                placeholder="One crisp line explaining the service value..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Detailed Description
              </label>
              <textarea
                rows={3}
                value={svcForm.description}
                onChange={(e) =>
                  setSvcForm({ ...svcForm, description: e.target.value })
                }
                placeholder="Full architecture, scope, and implementation capabilities..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Starting Price
                </label>
                <input
                  type="text"
                  value={svcForm.startingPrice}
                  onChange={(e) =>
                    setSvcForm({ ...svcForm, startingPrice: e.target.value })
                  }
                  placeholder="$1,500+"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">Turnaround</label>
                <input
                  type="text"
                  value={svcForm.turnaround}
                  onChange={(e) =>
                    setSvcForm({ ...svcForm, turnaround: e.target.value })
                  }
                  placeholder="2–4 weeks"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">Icon</label>
                <div className="flex items-center gap-2">
                  <span className="w-9 h-9 rounded-xl border border-[#23252A] bg-[#08090C] flex items-center justify-center text-violet-300 shrink-0">
                    <ServiceIcon name={svcForm.icon} className="w-4 h-4" />
                  </span>
                  <select
                    value={svcForm.icon}
                    onChange={(e) =>
                      setSvcForm({ ...svcForm, icon: e.target.value })
                    }
                    className="flex-1 rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-sm text-white"
                  >
                    {AVAILABLE_SERVICE_ICONS.map((icon) => (
                      <option key={icon} value={icon}>
                        {icon}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Deliverables (one per line)
                </label>
                <textarea
                  rows={3}
                  value={svcForm.deliverablesText}
                  onChange={(e) =>
                    setSvcForm({ ...svcForm, deliverablesText: e.target.value })
                  }
                  placeholder={"PCB schematic & firmware\nCloud telemetry web portal"}
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs text-gray-300">
                  Showcase Media (Photo/Video)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={svcForm.mediaUrl}
                    onChange={(e) =>
                      setSvcForm({ ...svcForm, mediaUrl: e.target.value })
                    }
                    placeholder="https://res.cloudinary.com/..."
                    className="flex-1 min-w-[160px] rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  />
                  <CloudinaryUploadButton
                    folder="services"
                    label="Upload Media"
                    onUploaded={(res) =>
                      setSvcForm((prev) => ({
                        ...prev,
                        mediaUrl: res.url,
                        mediaType: res.resourceType === "video" ? "video" : "image",
                      }))
                    }
                  />
                </div>
                {svcForm.mediaUrl && isImageMediaUrl(svcForm.mediaUrl, svcForm.mediaType) && (
                  <div className="mt-2 overflow-hidden rounded-xl border border-white/10 bg-[#06070A] max-w-xs">
                    <AutoResizeImage
                      src={svcForm.mediaUrl}
                      alt={svcForm.title || "Service media preview"}
                      caption={svcForm.tagline}
                      fitMode="fluid"
                      containerClassName="w-full"
                      imgClassName="max-h-36"
                      expandButtonPosition="top-right"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" variant="primary" size="sm" loading={submitting}>
                {!submitting && <Send className="w-4 h-4" aria-hidden="true" />}
                {editingId ? "Update & Resubmit to Admin" : "Submit Service to Admin"}
              </Button>
            </div>
          </form>
        )}

        {/* 2. PRODUCT SUBMISSION FORM */}
        {kind === "product" && (
          <form onSubmit={handleSubmitProduct} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Product Name *
                </label>
                <input
                  required
                  type="text"
                  value={prodForm.name}
                  onChange={(e) => setProdForm({ ...prodForm, name: e.target.value })}
                  placeholder="e.g., OmniSense Industrial Probe Node"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Product Category *
                </label>
                <input
                  required
                  type="text"
                  value={prodForm.category}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, category: e.target.value })
                  }
                  placeholder="Enterprise Hardware"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {PRODUCT_CATEGORY_PRESETS.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setProdForm({ ...prodForm, category: cat })}
                      className={`px-2 py-0.5 rounded-md text-[10px] border transition cursor-pointer ${
                        prodForm.category === cat
                          ? "border-violet-500 bg-violet-600/20 text-violet-200"
                          : "border-white/10 text-gray-400 hover:text-white"
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">Price *</label>
                <input
                  type="text"
                  value={prodForm.price}
                  onChange={(e) => setProdForm({ ...prodForm, price: e.target.value })}
                  placeholder="$1,999"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">SKU</label>
                <input
                  type="text"
                  value={prodForm.sku}
                  onChange={(e) => setProdForm({ ...prodForm, sku: e.target.value })}
                  placeholder="OF-NODE-01"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Availability
                </label>
                <select
                  value={prodForm.availability}
                  onChange={(e) =>
                    setProdForm({
                      ...prodForm,
                      availability: e.target.value as ProductAvailability,
                    })
                  }
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-sm text-white"
                >
                  <option value="enterprise_quote">Enterprise Quote</option>
                  <option value="made_to_order">Made to Order</option>
                  <option value="in_stock">In Stock</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">Tagline *</label>
              <input
                required
                type="text"
                value={prodForm.tagline}
                onChange={(e) =>
                  setProdForm({ ...prodForm, tagline: e.target.value })
                }
                placeholder="Precision telemetry controller with 3D digital twin support."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Product Description
              </label>
              <textarea
                rows={3}
                value={prodForm.description}
                onChange={(e) =>
                  setProdForm({ ...prodForm, description: e.target.value })
                }
                placeholder="Architecture, materials, deployment guidance..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="rounded-2xl border border-[#23252A] bg-[#08090C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white">Product Images</p>
                <CloudinaryUploadButton
                  folder="products"
                  accept="image/*"
                  label="Upload Product Photo"
                  onUploaded={(res) =>
                    setProdForm((prev) => ({
                      ...prev,
                      images: [...prev.images, res.url],
                    }))
                  }
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={prodForm.manualImageUrl}
                  onChange={(e) =>
                    setProdForm({ ...prodForm, manualImageUrl: e.target.value })
                  }
                  placeholder="Or paste product image URL (https://...)"
                  className="flex-1 min-w-[180px] rounded-xl border border-[#23252A] bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    const url = prodForm.manualImageUrl.trim();
                    if (!url) return;
                    if (!isValidHttpInput(url)) {
                      setError("Please enter a valid http(s) image URL.");
                      return;
                    }
                    setProdForm((prev) => ({
                      ...prev,
                      images: [...prev.images, url],
                      manualImageUrl: "",
                    }));
                  }}
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Add Image
                </Button>
              </div>
              {prodForm.images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {prodForm.images.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className="relative rounded-xl border border-white/10 overflow-hidden aspect-square bg-[#06070A] flex items-center justify-center"
                    >
                      <AutoResizeImage
                        src={url}
                        alt={`Product ${idx + 1}`}
                        caption={prodForm.name || `Image ${idx + 1}`}
                        gallery={prodForm.images.map((imgUrl, i) => ({
                          url: imgUrl,
                          title: prodForm.name || "Product Draft",
                          caption: `Image ${i + 1}`,
                        }))}
                        galleryIndex={idx}
                        fitMode="contain"
                        containerClassName="w-full h-full"
                        expandButtonPosition="bottom-right"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setProdForm((prev) => ({
                            ...prev,
                            images: prev.images.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label={`Remove product image ${idx + 1}`}
                        className="absolute top-1 right-1 z-20 p-1 rounded bg-black/75 text-rose-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-violet-500/25 bg-[#08090C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Box className="w-4 h-4 text-violet-400" aria-hidden="true" />
                  3D Product Model (.glb, .gltf, .obj or 3D image)
                </p>
                <CloudinaryUploadButton
                  folder="products"
                  accept=".glb,.gltf,.obj,model/gltf-binary,model/gltf+json,image/*"
                  label="Upload 3D Asset"
                  onUploaded={(res) => {
                    const lower = (res.fileName || res.url).toLowerCase();
                    const fmt = lower.endsWith(".glb")
                      ? "glb"
                      : lower.endsWith(".gltf")
                        ? "gltf"
                        : lower.endsWith(".obj")
                          ? "obj"
                          : "image3d";
                    setProdForm((prev) => ({
                      ...prev,
                      model3dUrl: res.url,
                      model3dFormat: fmt,
                    }));
                  }}
                />
              </div>
              <input
                type="text"
                value={prodForm.model3dUrl}
                onChange={(e) =>
                  setProdForm({ ...prodForm, model3dUrl: e.target.value })
                }
                placeholder="https://res.cloudinary.com/.../*.glb"
                className="w-full rounded-xl border border-[#23252A] bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              {debouncedModelUrl && (
                <Product3DViewer
                  url={debouncedModelUrl}
                  format={prodForm.model3dFormat}
                  alt={prodForm.name || "3D Preview"}
                  className="h-56 w-full"
                />
              )}
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Technical Specifications, Probe Depth &amp; Dimensions (one per line)
              </label>
              <textarea
                rows={3}
                value={prodForm.specsText}
                onChange={(e) =>
                  setProdForm({ ...prodForm, specsText: e.target.value })
                }
                placeholder={"Probe Depth: 120mm IP68 Stainless\nWi-Fi 6 + BLE 5.3 Telemetry\nCNC Obsidian Aluminum Housing"}
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" variant="primary" size="sm" loading={submitting}>
                {!submitting && <Send className="w-4 h-4" aria-hidden="true" />}
                {editingId ? "Update & Resubmit to Admin" : "Submit Product to Admin"}
              </Button>
            </div>
          </form>
        )}

        {/* 3. PROJECT SUBMISSION FORM */}
        {kind === "project" && (
          <form onSubmit={handleSubmitProject} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Project Title *
                </label>
                <input
                  required
                  type="text"
                  value={projForm.title}
                  onChange={(e) =>
                    setProjForm({ ...projForm, title: e.target.value })
                  }
                  placeholder="e.g., Autonomous Hydroponics Dashboard"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Category *
                </label>
                <input
                  required
                  type="text"
                  value={projForm.category}
                  onChange={(e) =>
                    setProjForm({ ...projForm, category: e.target.value })
                  }
                  placeholder="IoT Solutions"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Linked Service
                </label>
                <select
                  value={projForm.serviceId}
                  onChange={(e) => {
                    const svc = services.find((s) => s.id === e.target.value);
                    setProjForm((prev) => ({
                      ...prev,
                      serviceId: e.target.value,
                      category: svc?.category || prev.category,
                    }));
                  }}
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-sm text-white"
                >
                  <option value="">General Studio Build</option>
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Client / Brand Name
                </label>
                <input
                  type="text"
                  value={projForm.clientName}
                  onChange={(e) =>
                    setProjForm({ ...projForm, clientName: e.target.value })
                  }
                  placeholder="e.g., Aether Corp"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">Status</label>
                <select
                  value={projForm.status}
                  onChange={(e) =>
                    setProjForm({
                      ...projForm,
                      status: e.target.value as ProjectStatus,
                    })
                  }
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3 py-2 text-sm text-white"
                >
                  <option value="completed">Completed</option>
                  <option value="in_progress">In Progress</option>
                  <option value="planning">Planning</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">Summary *</label>
              <input
                required
                type="text"
                value={projForm.summary}
                onChange={(e) =>
                  setProjForm({ ...projForm, summary: e.target.value })
                }
                placeholder="Short summary for portfolio card preview..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-gray-300 mb-1">
                Full Case Study Description
              </label>
              <textarea
                rows={3}
                value={projForm.description}
                onChange={(e) =>
                  setProjForm({ ...projForm, description: e.target.value })
                }
                placeholder="Challenge, architecture, measurable results..."
                className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Tags / Keywords (comma-separated)
                </label>
                <input
                  type="text"
                  value={projForm.tagsText}
                  onChange={(e) =>
                    setProjForm({ ...projForm, tagsText: e.target.value })
                  }
                  placeholder="Next.js, ESP32, IoT, Tailwind"
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-300 mb-1">
                  Live Demo URL
                </label>
                <input
                  type="url"
                  value={projForm.liveUrl}
                  onChange={(e) =>
                    setProjForm({ ...projForm, liveUrl: e.target.value })
                  }
                  placeholder="https://..."
                  className="w-full rounded-xl border border-[#23252A] bg-[#08090C] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-[#23252A] bg-[#08090C] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-white">
                  Project Photos &amp; Videos
                </p>
                <CloudinaryUploadButton
                  folder="projects"
                  label="Upload Photo/Video"
                  onUploaded={(res) =>
                    setProjForm((prev) => ({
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
                  type="text"
                  value={projForm.manualMediaUrl}
                  onChange={(e) =>
                    setProjForm({ ...projForm, manualMediaUrl: e.target.value })
                  }
                  placeholder="Or paste photo/video URL (https://...)"
                  className="flex-1 min-w-[180px] rounded-xl border border-[#23252A] bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                />
                <select
                  value={projForm.manualMediaType}
                  onChange={(e) =>
                    setProjForm({
                      ...projForm,
                      manualMediaType: e.target.value === "video" ? "video" : "image",
                    })
                  }
                  className="rounded-xl border border-[#23252A] bg-[#11131A] px-2.5 py-2 text-xs text-white"
                >
                  <option value="image">Image</option>
                  <option value="video">Video</option>
                </select>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => {
                    const url = projForm.manualMediaUrl.trim();
                    if (!url) return;
                    if (!isValidHttpInput(url)) {
                      setError("Please enter a valid http(s) media URL.");
                      return;
                    }
                    setProjForm((prev) => ({
                      ...prev,
                      media: [...prev.media, { url, type: prev.manualMediaType }],
                      manualMediaUrl: "",
                    }));
                  }}
                >
                  Add Media
                </Button>
              </div>
              {projForm.media.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {projForm.media.map((m, idx) => (
                    <div
                      key={`${m.url}-${idx}`}
                      className="relative rounded-xl border border-white/10 overflow-hidden aspect-video bg-[#06070A] flex items-center justify-center"
                    >
                      {m.type === "video" ? (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[11px] text-violet-300 gap-1">
                          <Film className="w-4 h-4" />
                          Video #{idx + 1}
                        </div>
                      ) : (
                        <AutoResizeImage
                          src={m.url}
                          alt={`Project media ${idx + 1}`}
                          caption={projForm.title || `Media ${idx + 1}`}
                          gallery={projForm.media
                            .filter((item) => isImageMediaUrl(item.url, item.type))
                            .map((item, i) => ({
                              url: item.url,
                              title: projForm.title || "Project Draft",
                              caption: `Media ${i + 1}`,
                            }))}
                          fitMode="contain"
                          containerClassName="w-full h-full"
                          expandButtonPosition="bottom-right"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setProjForm((prev) => ({
                            ...prev,
                            media: prev.media.filter((_, i) => i !== idx),
                          }))
                        }
                        aria-label={`Remove project media ${idx + 1}`}
                        className="absolute top-1 right-1 z-20 p-1 rounded bg-black/75 text-rose-300 hover:text-white cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" variant="primary" size="sm" loading={submitting}>
                {!submitting && <Send className="w-4 h-4" aria-hidden="true" />}
                {editingId ? "Update & Resubmit to Admin" : "Submit Project to Admin"}
              </Button>
            </div>
          </form>
        )}
      </div>

      {/* Member's Submission Tracker */}
      <div className="rounded-2xl border border-[#23252A] bg-[#0F1014] p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-[#F7F8F8]">
              My Submitted Services, Products &amp; Projects
            </h3>
            <p className="text-xs text-gray-400">
              Only approved items go live on the website. Edit any pending or
              change-requested draft here.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "pending", "approved", "rejected"] as ApprovalFilter[]).map(
              (f) => {
                const count =
                  f === "all"
                    ? mySubmissions.length
                    : mySubmissions.filter((i) => i.badge.filterKey === f).length;
                return (
                  <Button
                    key={f}
                    variant={listFilter === f ? "primary" : "secondary"}
                    size="xs"
                    onClick={() => setListFilter(f)}
                  >
                    {f === "all"
                      ? "All"
                      : f === "pending"
                        ? "Pending"
                        : f === "approved"
                          ? "Live Approved"
                          : "Needs Changes"}{" "}
                    ({count})
                  </Button>
                );
              }
            )}
          </div>
        </div>

        {filteredSubmissions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#23252A] bg-[#08090C] p-8 text-center text-xs sm:text-sm text-gray-400">
            No submissions in this filter yet. Use the form above to submit a new
            service, product, or project to Admin.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredSubmissions.map((item) => {
              const isEditable = item.badge.filterKey !== "approved";
              return (
                <div
                  key={`${item.entryType}:${item.id}`}
                  className="rounded-2xl border border-[#23252A] bg-[#08090C] p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-violet-500/35 bg-violet-600/15 px-2.5 py-0.5 text-[10px] font-mono uppercase text-violet-200">
                          {item.entryType}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {item.category}
                        </span>
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold uppercase ${item.badge.tone}`}
                        >
                          {item.badge.label}
                        </span>
                      </div>
                      <h4 className="font-display text-base font-bold text-white">
                        {item.title}
                      </h4>
                      <p className="text-xs text-gray-400">{item.summary}</p>
                    </div>

                    {isEditable ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => startEditSubmission(item)}
                      >
                        <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                        Edit Draft
                      </Button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-300">
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Published Live
                      </span>
                    )}
                  </div>

                  {item.reviewNote && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-100 flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <strong className="text-white">Admin Review Note:</strong>{" "}
                        {item.reviewNote}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
