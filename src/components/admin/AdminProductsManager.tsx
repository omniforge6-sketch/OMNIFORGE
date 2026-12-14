"use client";

import React, { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Box, CheckCircle2, Edit3, Loader2, Package, Plus, Save, Trash2, X } from "lucide-react";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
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
  price: "$1,999",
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

export function AdminProductsManager({
  products,
  onRefresh,
}: AdminProductsManagerProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_PRODUCT);
  const [manualImageUrl, setManualImageUrl] = useState("");
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState("");
  const [error, setError] = useState("");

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
    setEditingId(null);
    setForm({ ...EMPTY_PRODUCT, order: products.length + 1 });
    setManualImageUrl("");
    setFormOpen(true);
    setError("");
    setSavedBanner("");
    scrollToForm();
  }

  function openEdit(product: ProductItem) {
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
    if (!manualImageUrl.trim()) return;
    setForm((prev) => ({
      ...prev,
      images: [...prev.images, manualImageUrl.trim()],
    }));
    setManualImageUrl("");
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSavedBanner("");

    try {
      const specs = form.specsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const finalImages = manualImageUrl.trim()
        ? [...form.images, manualImageUrl.trim()]
        : form.images;

      const payload = {
        name: form.name,
        category: form.category,
        sku: form.sku,
        price: form.price,
        availability: form.availability,
        tagline: form.tagline,
        description: form.description || form.tagline,
        images: finalImages,
        model3dUrl: form.model3dUrl,
        model3dFormat: form.model3dFormat,
        specs,
        order: Number(form.order) || 1,
        featured: form.featured,
        published: form.published,
      };

      const url = editingId ? `/api/products/${editingId}` : "/api/products";
      const method = editingId ? "PATCH" : "POST";
      const res = await authFetch(url, {
        method,
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save product.");

      setManualImageUrl("");
      setSavedBanner(
        `Product "${form.name}" saved to Firestore (all existing products preserved).`
      );
      setFormOpen(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save product.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this product permanently from Firestore?")) return;
    const res = await authFetch(`/api/products/${id}`, { method: "DELETE" });
    if (res.ok) await onRefresh();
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
        <button
          type="button"
          onClick={openNew}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add New Product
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
              <label className="block text-xs text-gray-300 mb-1">Price / Tier</label>
              <input
                type="text"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder="$1,999 / Enterprise"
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
                value={form.order}
                onChange={(e) =>
                  setForm({ ...form, order: Number(e.target.value) || 1 })
                }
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
                  Enterprise Product Images (Cloudinary)
                </p>
                <p className="text-[11px] text-gray-500">
                  Upload high-resolution photos or product renders.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="products"
                accept="image/*"
                label="Upload Product Image"
                onUploaded={(res) =>
                  setForm((prev) => ({
                    ...prev,
                    images: [...prev.images, res.url],
                  }))
                }
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <input
                type="url"
                value={manualImageUrl}
                onChange={(e) => setManualImageUrl(e.target.value)}
                placeholder="Or paste an image URL..."
                className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={addManualImage}
                className="px-3.5 py-2 rounded-xl border border-white/15 text-xs text-gray-200 hover:bg-white/5"
              >
                Add Image URL
              </button>
            </div>

            {form.images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {form.images.map((imgUrl, idx) => (
                  <div
                    key={`${imgUrl}-${idx}`}
                    className="relative rounded-xl border border-white/10 bg-[#11131A] overflow-hidden aspect-video"
                  >
                    <img
                      src={imgUrl}
                      alt={`Product ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          images: prev.images.filter((_, i) => i !== idx),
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

          {/* 3D Product Model Uploader */}
          <div className="rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Box className="w-4 h-4 text-violet-400" />
                  3D Product Model Upload (.GLB, .GLTF, .OBJ, or 3D Render Image)
                </p>
                <p className="text-[11px] text-gray-500">
                  Visitors can rotate and zoom `.glb`/`.gltf`/`.obj` models directly on
                  the website.
                </p>
              </div>
              <CloudinaryUploadButton
                folder="products-3d"
                accept=".glb,.gltf,.obj,model/gltf-binary,model/gltf+json,image/*"
                label="Upload 3D Model"
                onUploaded={(res) => {
                  const lower = (res.fileName || res.url).toLowerCase();
                  const detectedFormat: "glb" | "gltf" | "obj" | "image3d" =
                    lower.endsWith(".glb")
                      ? "glb"
                      : lower.endsWith(".gltf")
                        ? "gltf"
                        : lower.endsWith(".obj")
                          ? "obj"
                          : "image3d";
                  setForm((prev) => ({
                    ...prev,
                    model3dUrl: res.url,
                    model3dFormat: detectedFormat,
                  }));
                }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
              <input
                type="url"
                value={form.model3dUrl}
                onChange={(e) => setForm({ ...form, model3dUrl: e.target.value })}
                placeholder="3D model URL (https://res.cloudinary.com/.../*.glb)"
                className="sm:col-span-3 rounded-xl border border-white/10 bg-[#11131A] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
              />
              <select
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

            {form.model3dUrl && (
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
                    className="text-rose-300 hover:underline"
                  >
                    Remove 3D Asset
                  </button>
                </div>
                <Product3DViewer
                  url={form.model3dUrl}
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
                {editingId ? "Save Product Changes" : "Save Product"}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 md:grid-cols-2 gap-2.5 sm:gap-4">
        {products.length === 0 ? (
          <div className="col-span-2 rounded-2xl border border-dashed border-white/15 bg-[#11131A] p-8 text-center text-sm text-gray-400">
            No products added yet. Click &ldquo;Add New Product&rdquo; above to add
            products with enterprise images and 3D models.
          </div>
        ) : (
          products.map((product) => {
            const thumb = product.images?.[0];
            return (
              <div
                key={product.id}
                className="rounded-xl sm:rounded-2xl border border-white/[0.08] bg-[#11131A] overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="h-24 sm:h-36 bg-[#0B0C10] border-b border-white/[0.06] relative flex items-center justify-center">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    ) : product.model3dUrl ? (
                      <div className="flex flex-col items-center gap-1 text-violet-300 text-[10px] sm:text-xs">
                        <Box className="w-5 h-5 sm:w-7 sm:h-7" aria-hidden="true" />
                        <span>3D Ready</span>
                      </div>
                    ) : (
                      <Package className="w-6 h-6 sm:w-7 sm:h-7 text-gray-600" aria-hidden="true" />
                    )}
                    <span className="absolute left-2 top-2 sm:left-3 sm:top-3 rounded-full bg-black/75 border border-white/10 px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-violet-300 truncate max-w-[85px] sm:max-w-none">
                      {product.category}
                    </span>
                    <div className="absolute right-2 top-2 sm:right-3 sm:top-3 flex items-center gap-1">
                      {product.model3dUrl && (
                        <span className="rounded-full bg-violet-600/90 px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-semibold text-white">
                          3D
                        </span>
                      )}
                      <span
                        className={`rounded-full px-1.5 sm:px-2.5 py-0.5 text-[9px] sm:text-[10px] font-semibold ${
                          product.published
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {product.published ? "Live" : "Draft"}
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 sm:p-4 space-y-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <h3 className="font-display text-xs sm:text-base font-bold text-white truncate">
                        {product.name}
                      </h3>
                      <span className="text-[10px] sm:text-xs font-semibold text-violet-300 tabular-nums shrink-0">
                        {product.price}
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-xs text-gray-400 line-clamp-2">
                      {product.tagline}
                    </p>
                    <p className="hidden sm:block text-[11px] text-gray-400">
                      {product.images?.length || 0} images ·{" "}
                      {product.specs?.length || 0} specs
                      {product.sku ? ` · SKU: ${product.sku}` : ""}
                    </p>
                  </div>
                </div>

                <div className="px-2.5 py-2 sm:px-4 sm:py-3 border-t border-white/[0.06] flex items-center justify-between gap-1">
                  <span className="text-[10px] sm:text-[11px] text-gray-400">
                    #{product.order}
                  </span>
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(product)}
                      className="inline-flex items-center gap-1 px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg border border-white/10 hover:border-violet-500/40 text-[11px] sm:text-xs text-gray-200 transition cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(product.id)}
                      aria-label={`Delete ${product.name}`}
                      title={`Delete ${product.name}`}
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
