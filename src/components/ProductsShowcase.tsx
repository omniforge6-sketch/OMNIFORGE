"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Box,
  CheckCircle2,
  Image as ImageIcon,
  Package,
  X,
} from "lucide-react";
import { Product3DViewer } from "@/components/Product3DViewer";
import { useAuth } from "@/context/AuthContext";
import type { ProductItem } from "@/types/domain";

interface ProductsShowcaseProps {
  products: ProductItem[];
  onRequestProduct: (product: ProductItem) => void;
}

const AVAILABILITY_LABEL: Record<ProductItem["availability"], string> = {
  in_stock: "In Stock",
  made_to_order: "Made to Order",
  enterprise_quote: "Enterprise Ready",
};

export function ProductsShowcase({
  products,
  onRequestProduct,
}: ProductsShowcaseProps) {
  const { user } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [activeProduct, setActiveProduct] = useState<ProductItem | null>(null);
  const [viewMode, setViewMode] = useState<"3d" | "images">("images");
  const [activeImageIndex, setActiveImageIndex] = useState(0);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    if (selectedCategory === "All") return products;
    return products.filter(
      (p) => (p.category || "").toLowerCase() === selectedCategory.toLowerCase()
    );
  }, [products, selectedCategory]);

  function openProductModal(product: ProductItem) {
    setActiveProduct(product);
    setActiveImageIndex(0);
    setViewMode(product.model3dUrl ? "3d" : "images");
  }

  return (
    <section
      id="products"
      className="py-12 sm:py-16 lg:py-20 border-b border-white/[0.06] bg-[#0D0F15]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8 sm:mb-10">
          <div>
            <span className="text-xs font-mono uppercase tracking-[0.16em] text-violet-400">
              04 / Our Products
            </span>
            <h2 className="mt-2 font-display text-2xl sm:text-4xl font-bold text-white">
              Enterprise Products &amp; 3D Hardware Catalog
            </h2>
            <p className="mt-2 max-w-2xl text-sm sm:text-base text-gray-400">
              Explore proprietary OmniForge products with high-resolution enterprise
              galleries and interactive 3D models managed dynamically from our Admin
              Dashboard.
            </p>
          </div>
          {user?.role === "admin" && (
            <Link
              href="/admin?tab=products"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-violet-500/40 bg-violet-500/10 text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition self-start"
            >
              Add / Manage Products
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        {/* Dynamic Category Filters */}
        {categories.length > 1 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:flex-wrap -mx-4 px-4 sm:mx-0 sm:px-0 pb-1 mb-6 sm:mb-8">
            {categories.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  onClick={() => setSelectedCategory(category)}
                  className={`shrink-0 px-4 py-2 rounded-full text-xs font-semibold border transition cursor-pointer ${
                    active
                      ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_20px_rgba(124,58,237,0.35)]"
                      : "border-white/10 bg-[#11131A] text-gray-400 hover:text-white hover:border-white/25"
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-[#11131A]/70 p-12 text-center space-y-3">
            <Package className="w-9 h-9 text-violet-400 mx-auto" />
            <h3 className="font-display text-xl font-semibold text-white">
              {products.length === 0
                ? "No Enterprise Products Added Yet"
                : `No Products in "${selectedCategory}" Yet`}
            </h3>
            <p className="text-sm text-gray-400 max-w-md mx-auto">
              Products load dynamically from Firestore. Admins can add new products,
              enterprise photos, and interactive `.glb` / `.gltf` 3D models right from
              the Admin UI.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {filteredProducts.map((product) => {
              const primaryImage = product.images?.[0];

              return (
                <article
                  key={product.id}
                  onClick={() => openProductModal(product)}
                  className="group cursor-pointer rounded-3xl border border-white/[0.08] bg-[#11131A] overflow-hidden hover:border-violet-500/50 transition flex flex-col justify-between"
                >
                  <div>
                    <div className="relative aspect-[16/10] bg-[#0B0C10] overflow-hidden border-b border-white/[0.06]">
                      {primaryImage ? (
                        <img
                          src={primaryImage}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                      ) : product.model3dUrl ? (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-violet-950/40 via-[#11131A] to-[#0B0C10]">
                          <Box className="w-10 h-10 text-violet-400" />
                          <span className="text-xs font-mono text-violet-200">
                            Interactive 3D Model Ready
                          </span>
                        </div>
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-gray-600 gap-2">
                          <Package className="w-8 h-8 text-violet-500/50" />
                          <span className="text-[11px] font-mono uppercase tracking-wider text-gray-500">
                            {product.category}
                          </span>
                        </div>
                      )}

                      <span className="absolute left-3 top-3 rounded-full bg-[#0B0C10]/85 backdrop-blur-md border border-white/10 px-3 py-1 text-[11px] font-medium text-violet-300">
                        {product.category}
                      </span>

                      {product.model3dUrl && (
                        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-violet-600/90 border border-violet-400/50 px-2.5 py-1 text-[10px] font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.5)]">
                          <Box className="w-3 h-3" />
                          3D View
                        </span>
                      )}
                    </div>

                    <div className="p-6 space-y-3">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-mono text-gray-400">
                          {product.sku ? `SKU: ${product.sku}` : "Enterprise Edition"}
                        </span>
                        <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 font-medium text-emerald-300">
                          {AVAILABILITY_LABEL[product.availability] || "Enterprise"}
                        </span>
                      </div>

                      <h3 className="font-display text-lg font-bold text-white group-hover:text-violet-200 transition">
                        {product.name}
                      </h3>

                      <p className="text-sm text-gray-400 line-clamp-2 leading-relaxed">
                        {product.tagline}
                      </p>
                    </div>
                  </div>

                  <div className="px-6 pb-5 pt-3 flex items-center justify-between gap-2 border-t border-white/[0.05]">
                    <span className="text-sm font-semibold text-white">
                      {product.price || "Enterprise Quote"}
                    </span>
                    <span className="text-xs font-medium text-violet-300 inline-flex items-center gap-1">
                      {product.model3dUrl ? "Inspect 3D" : "Inspect Specs"}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Product 3D & Enterprise Gallery Modal */}
      {activeProduct && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-md p-2 sm:p-4 overflow-y-auto">
          <div className="relative w-full max-w-4xl max-h-[92dvh] overflow-y-auto rounded-2xl sm:rounded-3xl border border-white/10 bg-[#11131A] p-4 sm:p-8 shadow-2xl my-auto">
            <button
              type="button"
              onClick={() => setActiveProduct(null)}
              className="absolute right-3.5 top-3.5 sm:right-5 sm:top-5 z-10 p-2 rounded-xl border border-white/10 bg-[#11131A]/90 text-gray-400 hover:text-white transition"
              aria-label="Close product modal"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="space-y-6">
              <div className="pr-10">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  <span className="rounded-full bg-violet-600/20 border border-violet-500/40 px-3 py-1 text-xs font-semibold text-violet-200">
                    {activeProduct.category}
                  </span>
                  {activeProduct.sku && (
                    <span className="text-xs font-mono text-gray-400">
                      SKU: {activeProduct.sku}
                    </span>
                  )}
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-xs text-emerald-300">
                    {AVAILABILITY_LABEL[activeProduct.availability] || "Enterprise"}
                  </span>
                </div>
                <h3 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  {activeProduct.name}
                </h3>
              </div>

              {/* Switch between Interactive 3D and Enterprise Images */}
              {(activeProduct.model3dUrl || activeProduct.images?.length > 0) && (
                <div className="space-y-3">
                  {activeProduct.model3dUrl && activeProduct.images?.length > 0 && (
                    <div className="flex sm:inline-flex w-full sm:w-auto rounded-xl border border-white/10 bg-[#0B0C10] p-1 gap-1">
                      <button
                        type="button"
                        onClick={() => setViewMode("3d")}
                        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          viewMode === "3d"
                            ? "bg-violet-600 text-white"
                            : "text-gray-400 hover:text-white"
                        }`}
                      >
                        <Box className="w-3.5 h-3.5" />
                        Interactive 3D
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewMode("images")}
                        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          viewMode === "images"
                            ? "bg-violet-600 text-white"
                            : "text-gray-400 hover:text-white"
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        Images ({activeProduct.images.length})
                      </button>
                    </div>
                  )}

                  {viewMode === "3d" && activeProduct.model3dUrl ? (
                    <Product3DViewer
                      url={activeProduct.model3dUrl}
                      format={activeProduct.model3dFormat}
                      alt={activeProduct.name}
                      className="h-[250px] sm:h-[340px] lg:h-[400px] w-full"
                    />
                  ) : activeProduct.images?.length > 0 ? (
                    <div className="space-y-3">
                      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black aspect-video">
                        <img
                          src={activeProduct.images[activeImageIndex]}
                          alt={activeProduct.name}
                          className="w-full h-full object-contain"
                        />
                      </div>
                      {activeProduct.images.length > 1 && (
                        <div className="flex items-center gap-2 overflow-x-auto pb-1">
                          {activeProduct.images.map((imgUrl, idx) => (
                            <button
                              key={`${imgUrl}-${idx}`}
                              type="button"
                              onClick={() => setActiveImageIndex(idx)}
                              className={`w-20 h-14 rounded-xl overflow-hidden border transition shrink-0 ${
                                idx === activeImageIndex
                                  ? "border-violet-500 ring-2 ring-violet-500/40"
                                  : "border-white/10 opacity-70 hover:opacity-100"
                              }`}
                            >
                              <img
                                src={imgUrl}
                                alt={`${activeProduct.name} ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-7 space-y-3">
                  <p className="text-sm sm:text-base text-gray-300 leading-relaxed whitespace-pre-line">
                    {activeProduct.description || activeProduct.tagline}
                  </p>
                </div>

                <div className="lg:col-span-5 rounded-2xl border border-white/10 bg-[#0B0C10]/80 p-5 space-y-3">
                  <h4 className="text-xs font-mono uppercase tracking-wider text-violet-300">
                    Enterprise Specifications
                  </h4>
                  {activeProduct.specs?.length > 0 ? (
                    <ul className="space-y-2">
                      {activeProduct.specs.map((spec, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2 text-xs text-gray-200"
                        >
                          <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" />
                          <span>{spec}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-gray-500">
                      Contact our engineering team for full datasheet &amp; enterprise
                      deployment options.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-gray-400">Pricing / Licensing</p>
                  <p className="font-display text-lg font-bold text-white">
                    {activeProduct.price || "Enterprise Quote"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const selected = activeProduct;
                    setActiveProduct(null);
                    onRequestProduct(selected);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                >
                  Order / Request Enterprise Quote
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
