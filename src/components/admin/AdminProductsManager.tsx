"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Box, CheckCircle2, Edit3, Loader2, Package, Plus, Save, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { useToast } from "@/context/ToastContext";
import { usePendingUploads } from "@/lib/pending-uploads";
import { authFetch } from "@/lib/api-client";
import type { ProductAvailability, ProductItem } from "@/types/domain";

const Product3DViewer = dynamic(
  () => import("@/components/Product3DViewer").then((mod) => mod.Product3DViewer),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 w-full rounded-2xl border border-violet-500/30 bg-[#0B0C10] flex flex-col items-center justify-center gap-2 text-xs text-gray-300">
        <Loader2 className="w-5 h-5 animate-spin text-violet-400" aria-hidden="true" />
        <span>Loading 3D preview engine...</span>
      </div>
    ),
  }
);

interface AdminProductsManagerProps {
  products: ProductItem[];
  onRefresh: () => Promise<void>;
}

const EMPTY_PRODUCT = {
  name: "",
  category: "Enterprise Hardware",
  sku: "",
  price: "₹1,999",
  availability: "enterprise_quote" as ProductAvailability,
  tagline: "",
  description: "",
  images: [] as string[],
  model3dUrl: "",
  model3dFormat: "" as "" | "glb" | "gltf" | "obj" | "image3d",
  specsText: "",
  order: 1,
  featured: false,
  published: true,
};

function isValidAssetUrl(raw: string): boolean {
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

function inferModelFormatFromUrl(
  rawUrl: string
): "" | "glb" | "gltf" | "obj" | "image3d" {
  const clean = rawUrl.trim().toLowerCase().split("?")[0]?.split("#")[0] || "";
  if (!clean) return "";
  if (clean.endsWith(".glb")) return "glb";
  if (clean.endsWith(".gltf")) return "gltf";
  if (clean.endsWith(".obj")) return "obj";
  return "";
}

export function AdminProductsManager({
  products,
  onRefresh,
}: AdminProductsManagerProps) {
  const toast = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [manualImageUrl, setManualImageUrl] = useState("");
  const [debouncedModelUrl, setDebouncedModelUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState("");
  const [error, setError] = useState("");
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!formOpen) {
      clearAll();
    }
  }, [formOpen, clearAll]);

  useEffect(() => {
    const trimmed = form.model3dUrl.trim();
    if (!trimmed || !isValidAssetUrl(trimmed)) {
      setDebouncedModelUrl("");
      return;
    }
    const timer = setTimeout(() => {
      setDebouncedModelUrl(trimmed);
    }, 450);
    return () => clearTimeout(timer);
  }, [form.model3dUrl]);

  function scrollToForm() {
    requestAnimationFrame(() =>
      formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );
  }

  const existingCategories = useMemo(() => {
    const set = new Set<string>([
      "Enterprise Hardware",
      "IoT Devices",
      "Smart Displays",
      "Digital Kits",
      "Studio Gear",
    ]);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  function openNew() {
    clearAll();
    setEditingId(null);
    setForm({ ...EMPTY_PRODUCT, order: products.length + 1 });
    setManualImageUrl("");
    setFormOpen(true);
    setError("");
    setSavedBanner("");
    scrollToForm();
  }

  function openEdit(product: ProductItem) {
    clearAll();
    setEditingId(product.id);
    setForm({
      name: product.name,
      category: product.category,
      sku: product.sku || "",
      price: product.price || "",
      availability: product.availability || "enterprise_quote",
      tagline: product.tagline,
      description: product.description || "",
      images: product.images || [],
      model3dUrl: product.model3dUrl || "",
      model3dFormat: product.model3dFormat || "",
      specsText: (product.specs || []).join("\n"),
      order: product.order ?? 1,
      featured: Boolean(product.featured),
      published: product.published !== false,
    });
    setManualImageUrl("");
    setFormOpen(true);
    setError("");
    setSavedBanner("");
    scrollToForm();
  }

  function addManualImage() {
    const trimmed = manualImageUrl.trim();
    if (!trimmed) return;
    if (!isValidAssetUrl(trimmed)) {
      setError("Please enter a valid https:// or http:// image URL.");
      return;
    }
    setError("");
    setForm((prev) => ({
      ...prev,
      images: [...prev.images, trimmed],
    }));
    setManualImageUrl("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSavedBanner("");

    try {
      const name = form.name.trim();
      const category = form.category.trim();
      const tagline = form.tagline.trim();
      if (!name || !category || !tagline) {
        throw new Error("Product name, category, and tagline are required.");
      }

      const pendingImage = manualImageUrl.trim();
      if (pendingImage && !isValidAssetUrl(pendingImage)) {
        throw new Error("Manual image URL must start with https:// or http://.");
      }
      const rawModelUrl = form.model3dUrl.trim();
      if (rawModelUrl && !rawModelUrl.startsWith("blob:") && !isValidAssetUrl(rawModelUrl)) {
        throw new Error("3D model URL must start with https:// or http://.");
      }

      const specs = form.specsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const candidateImages = pendingImage
        ? [...form.images, pendingImage]
        : form.images;

      const uploadSession = await commitUploads([...candidateImages, rawModelUrl]);

      try {
        const finalImages = Array.from(
          new Set(candidateImages.map((u) => uploadSession.resolveUrl(u)).filter(Boolean))
        ).slice(0, 15);
        const imagePublicIds = candidateImages
          .map((orig) => uploadSession.getPublicId(orig))
          .filter((p): p is string => Boolean(p));
        const resolvedModelUrl = rawModelUrl ? uploadSession.resolveUrl(rawModelUrl) : "";
        const model3dPublicId = rawModelUrl
          ? uploadSession.getPublicId(rawModelUrl)
          : undefined;

        const payload = {
          name,
          category,
          sku: form.sku.trim(),
          price: form.price.trim(),
          availability: form.availability,
          tagline,
          description: form.description.trim() || tagline,
          images: finalImages,
          ...(imagePublicIds.length > 0 ? { imagePublicIds } : {}),
          model3dUrl: resolvedModelUrl,
          ...(model3dPublicId ? { model3dPublicId } : {}),
          model3dFormat: form.model3dFormat,
          specs,
          order: Number.isFinite(form.order) ? Math.max(0, Math.trunc(form.order)) : 1,
          featured: form.featured,
          published: form.published,
        };

        const url = editingId ? `/api/products/${editingId}` : "/api/products";
        const method = editingId ? "PATCH" : "POST";
        const res = await authFetch(url, {
          method,
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to save product.");

        uploadSession.commitCleanup();
        setManualImageUrl("");
        setSavedBanner(
          `Product "${name}" saved to Firestore (all existing products preserved).`
        );
        setFormOpen(false);
        setEditingId(null);
        await onRefresh();
      } catch (dbErr) {
        await uploadSession.rollback();
        throw dbErr;
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save product.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(product: ProductItem) {
    if (!confirm(`Delete "${product.name}" permanently from Firestore?`)) return;
    setDeletingId(product.id);
    setError("");
    setSavedBanner("");
    try {
      const res = await authFetch(`/api/products/${product.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete product.");
      }
      if (editingId === product.id) {
        setFormOpen(false);
        setEditingId(null);
      }
      setSavedBanner(`Deleted product "${product.name}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete product.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleQuickApprove(product: ProductItem) {
    setApprovingId(product.id);
    setError("");
    setSavedBanner("");
    try {
      const res = await authFetch(`/api/products/${product.id}`, {
        method: "PATCH",
        body: JSON.stringify({ approvalAction: "approve" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to approve product.");
      }
      setSavedBanner(`Approved "${product.name}" and published live.`);
      toast.success(
        `Product "${product.name}" published live`,
        undefined,
        {
          label: "Undo (Unpublish)",
          onClick: async () => {
            const revertRes = await authFetch(`/api/products/${product.id}`, {
              method: "PATCH",
              body: JSON.stringify({ published: false }),
            });
            const revertData = await revertRes.json().catch(() => ({}));
            if (!revertRes.ok) {
              throw new Error(revertData.error || "Unable to unpublish product.");
            }
            await onRefresh();
            toast.info("Product unpublished from public showcase");
          },
        }
      );
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to approve product.";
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
            Enterprise Products &amp; 3D Catalog
          </h2>
          <p className="text-xs sm:text-sm text-gray-400">
            Add products directly from the UI with enterprise image galleries and
            interactive 3D models (`.glb`, `.gltf`, `.obj`, or 3D renders).
          </p>
        </div>
        <Button
          variant="primary"
          size="md"
          onClick={openNew}
          className="w-full sm:w-auto"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add New Product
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
            aria-label="Dismiss product error"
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
            aria-label="Dismiss product notice"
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
              {editingId ? "Edit Product" : "Add New Enterprise Product"}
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
              <label className="block text-xs text-gray-300 mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g., OmniSense Edge IoT Hub Pro"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Category *</label>
              <input
                type="text"
                required
                list="product-category-suggestions"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
              <datalist id="product-category-suggestions">
                {existingCategories.map((cat) => (
                  <option key={cat} value={cat} />
                ))}
              </datalist>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs text-gray-300 mb-1">SKU / Model ID</label>
              <input
                type="text"
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                placeholder="OF-HUB-01"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Price / Tier (INR ₹)</label>
              <input
                type="text"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="₹1,999 / Enterprise"
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs text-gray-300 mb-1">Availability</label>
              <select
                value={form.availability}
                onChange={(e) =>
                  setForm({
                    ...form,
                    availability: e.target.value as ProductAvailability,
                  })
                }
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
              >
                <option value="in_stock">In Stock</option>
                <option value="made_to_order">Made to Order</option>
                <option value="enterprise_quote">Enterprise Quote</option>
              </select>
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

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Short Tagline *
            </label>
            <input
              type="text"
              required
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              placeholder="Concise pitch for the product card..."
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Full Enterprise Description
            </label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Enterprise Images Uploader */}
          <div className="rounded-2xl border border-white/10 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white">
                  Enterprise Product Images ({form.images.length}/15 · Cloudinary)
                </p>
                <p className="text-[11px] text-gray-400">
                  Preview photos locally first — files only upload to Cloudinary when you click Save.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="products"
                accept="image/*"
                multiple
                label="Select Product Photos"
                onQueueFiles={queueFiles}
                onQueued={(items) =>
                  setForm((prev) => {
                    const added = items
                      .map((item) => item.previewUrl)
                      .filter((u) => !prev.images.includes(u));
                    return {
                      ...prev,
                      images: [...prev.images, ...added].slice(0, 15),
                    };
                  })
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                aria-label="Manual product image URL"
                value={manualImageUrl}
                onChange={(e) => setManualImageUrl(e.target.value)}
                placeholder="Or paste an image URL..."
                className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={addManualImage}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-gray-200 hover:bg-white/5 cursor-pointer"
              >
                Add Image URL
              </button>
            </div>

            {form.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {form.images.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="relative rounded-xl border border-white/10 bg-[#06070A] overflow-hidden aspect-video flex items-center justify-center"
                  >
                    <AutoResizeImage
                      src={imgUrl}
                      alt={`Product ${idx + 1}`}
                      caption={form.name || `Image ${idx + 1}`}
                      gallery={form.images.map((url, i) => ({
                        url,
                        title: form.name || "Product Image",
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
                        setForm((prev) => ({
                          ...prev,
                          images: [imgUrl, ...prev.images.filter((_, i) => i !== idx)],
                        }))
                      }
                      className={`absolute top-1.5 left-1.5 z-20 px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                        idx === 0
                          ? "bg-violet-600 text-white"
                          : "bg-black/75 text-gray-200 hover:bg-violet-600/80"
                      }`}
                    >
                      {idx === 0 ? "Cover" : "Set Cover"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        discardPreview(imgUrl);
                        setForm((prev) => ({
                          ...prev,
                          images: prev.images.filter((_, i) => i !== idx),
                        }));
                      }}
                      aria-label={`Remove product image ${idx + 1}`}
                      className="absolute top-1.5 right-1.5 z-20 p-1 rounded-md bg-black/75 text-rose-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 3D Product Model Uploader */}
          <div className="rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Box className="w-4 h-4 text-violet-400" />
                  3D Product Model Upload (.GLB, .GLTF, .OBJ, or 3D Render Image)
                </p>
                <p className="text-[11px] text-gray-400">
                  Visitors can rotate and zoom `.glb`/`.gltf`/`.obj` models directly on
                  the website.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="products-3d"
                accept=".glb,.gltf,.obj,model/gltf-binary,model/gltf+json,image/*"
                label="Select 3D Model"
                onQueueFiles={queueFiles}
                onQueued={(items) => {
                  const first = items[0];
                  if (!first) return;
                  const lower = first.fileName.toLowerCase();
                  const detectedFormat: "glb" | "gltf" | "obj" | "image3d" =
                    lower.endsWith(".glb")
                      ? "glb"
                      : lower.endsWith(".gltf")
                        ? "gltf"
                        : lower.endsWith(".obj")
                          ? "obj"
                          : "image3d";
                  setForm((prev) => {
                    if (prev.model3dUrl.startsWith("blob:")) {
                      discardPreview(prev.model3dUrl);
                    }
                    return {
                      ...prev,
                      model3dUrl: first.previewUrl,
                      model3dFormat: detectedFormat,
                    };
                  });
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="text"
                aria-label="3D product model URL"
                value={form.model3dUrl}
                onChange={(e) => {
                  const nextUrl = e.target.value;
                  const inferred = inferModelFormatFromUrl(nextUrl);
                  setForm((prev) => ({
                    ...prev,
                    model3dUrl: nextUrl,
                    model3dFormat: nextUrl.trim() ? inferred || "" : "",
                  }));
                }}
                placeholder="3D model URL (https://res.cloudinary.com/.../*.glb)"
                className="sm:col-span-3 rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <select
                aria-label="3D model format"
                value={form.model3dFormat}
                onChange={(e) =>
                  setForm({
                    ...form,
                    model3dFormat: e.target.value as typeof form.model3dFormat,
                  })
                }
                className="rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white"
              >
                <option value="">Auto-detect</option>
                <option value="glb">GLB (.glb)</option>
                <option value="gltf">GLTF (.gltf)</option>
                <option value="obj">OBJ (.obj)</option>
                <option value="image3d">3D Render Image</option>
              </select>
            </div>

            {form.model3dUrl.startsWith("blob:") && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-3 py-2 text-xs text-violet-200">
                <span>
                  3D asset staged locally ({form.model3dFormat.toUpperCase() || "FILE"}) — will upload when you click Save.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    discardPreview(form.model3dUrl);
                    setForm((prev) => ({ ...prev, model3dUrl: "", model3dFormat: "" }));
                  }}
                  className="text-rose-300 hover:text-white cursor-pointer"
                >
                  Remove
                </button>
              </div>
            )}

            {debouncedModelUrl && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-gray-400">
                  <span>Live 3D Preview:</span>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        model3dUrl: "",
                        model3dFormat: "",
                      }))
                    }
                    className="text-rose-300 hover:underline cursor-pointer"
                  >
                    Remove 3D Asset
                  </button>
                </div>
                <Product3DViewer
                  url={debouncedModelUrl}
                  format={form.model3dFormat}
                  alt={form.name || "3D Preview"}
                  className="h-64 w-full"
                />
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs text-gray-300 mb-1">
              Enterprise Specifications (one per line)
            </label>
            <textarea
              rows={3}
              value={form.specsText}
              onChange={(e) => setForm({ ...form, specsText: e.target.value })}
              placeholder={"Dual-band Wi-Fi + BLE 5.3 Mesh\nCNC anodized obsidian aluminum enclosure\n24/7 SLA enterprise telemetry"}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-sm text-white focus:border-violet-500 focus:outline-none"
            />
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
                Published on website
              </label>
              <label className="inline-flex items-center gap-2 text-xs text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.featured}
                  onChange={(e) => setForm({ ...form, featured: e.target.checked })}
                  className="rounded border-white/20 bg-[#0B0C10] text-violet-600"
                />
                Featured product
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
                {editingId ? "Save Product Changes" : "Save Product"}
              </Button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        {products.length === 0 ? (
          <div className="sm:col-span-2 rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No products added yet. Click &ldquo;Add New Product&rdquo; above to add
            products with enterprise images and 3D models.
          </div>
        ) : (
          products.map((product) => {
            const thumb = product.images?.[0];
            const thumbBroken = Boolean(brokenThumbs[product.id]);
            return (
              <div
                key={product.id}
                className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-36 sm:h-44 bg-[#06070A] border-b border-white/[0.06] relative flex items-center justify-center p-1.5">
                    {thumb && !thumbBroken ? (
                      <AutoResizeImage
                        src={thumb}
                        alt={product.name}
                        caption={product.tagline}
                        gallery={(product.images || []).map((url, idx) => ({
                          url,
                          title: product.name,
                          caption: `Image ${idx + 1}`,
                        }))}
                        fitMode="contain"
                        containerClassName="w-full h-full"
                        expandButtonPosition="bottom-right"
                        onImageError={() =>
                          setBrokenThumbs((prev) => ({ ...prev, [product.id]: true }))
                        }
                      />
                    ) : product.model3dUrl ? (
                      <div className="flex flex-col items-center gap-1 text-violet-300 text-xs">
                        <Box className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
                        <span>3D Ready</span>
                      </div>
                    ) : (
                      <Package className="w-6 h-6 sm:w-7 sm:h-7 text-gray-400" aria-hidden="true" />
                    )}
                    <span className="absolute left-2 top-2 sm:left-3 sm:top-3 rounded-full bg-black/75 border border-white/10 px-2 py-0.5 text-[10px] font-medium text-violet-300 truncate max-w-[120px] sm:max-w-none">
                      {product.category}
                    </span>
                    <div className="absolute right-2 top-2 sm:right-3 sm:top-3 flex items-center gap-1">
                      {product.approvalStatus === "pending" && (
                        <span className="rounded-full bg-cyan-500/20 text-cyan-200 border border-cyan-500/35 px-2 py-0.5 text-[10px] font-semibold">
                          Member Pending
                        </span>
                      )}
                      {product.model3dUrl && (
                        <span className="rounded-full bg-violet-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">
                          3D
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          product.published
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {product.published ? "Live" : "Draft"}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 sm:p-4 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <h3 className="font-display text-sm sm:text-base font-bold text-white truncate">
                        {product.name}
                      </h3>
                      <span className="text-xs font-semibold text-violet-300 tabular-nums shrink-0">
                        {product.price}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 line-clamp-2">
                      {product.tagline}
                    </p>
                    <p className="text-[11px] text-gray-400">
                      {product.images?.length || 0} images ·{" "}
                      {product.specs?.length || 0} specs
                      {product.sku ? ` · SKU: ${product.sku}` : ""}
                    </p>
                  </div>
                </div>

                <div className="px-3 py-2.5 sm:px-4 sm:py-3 border-t border-white/[0.06] flex items-center justify-between gap-2">
                  <span className="text-[11px] text-gray-400">
                    #{product.order}
                  </span>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {product.approvalStatus === "pending" && (
                      <Button
                        variant="success"
                        size="xs"
                        loading={approvingId === product.id}
                        disabled={approvingId === product.id || deletingId === product.id}
                        onClick={() => void handleQuickApprove(product)}
                      >
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Approve Live
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => openEdit(product)}
                    >
                      <Edit3 className="w-3 h-3" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="destructive"
                      size="xs"
                      loading={deletingId === product.id}
                      disabled={deletingId === product.id}
                      onClick={() => handleDelete(product)}
                      aria-label={`Delete ${product.name}`}
                      title={`Delete ${product.name}`}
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
