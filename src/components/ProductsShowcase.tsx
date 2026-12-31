"use client";

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowUpRight,
  Box,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Maximize2,
  Package,
  Search,
  ShoppingBag,
  X,
} from "lucide-react";
import { AutoResizeImage } from "@/components/AutoResizeImage";
import { ModalDialog } from "@/components/ModalDialog";
import { SectionErrorBoundary } from "@/components/SectionErrorBoundary";
import { ShowcaseExpandBar } from "@/components/ShowcaseExpandBar";
import SpotlightCard from "@/components/react-bits/SpotlightCard";
import { useAuth } from "@/context/AuthContext";
import { useImageLightbox } from "@/context/ImageLightboxContext";
import { getAutoResizedImageUrl } from "@/lib/image-resize";
import {
  DEFAULT_PAYMENT_SETTINGS,
  formatInr,
  parseInrPrice,
  sanitizePaymentSettings,
} from "@/lib/payment";
import { useDebouncedValue } from "@/lib/use-debounce";
import type { PaymentSettings, ProductItem } from "@/types/domain";

const BuyProductModal = dynamic(
  () => import("@/components/BuyProductModal").then((mod) => mod.BuyProductModal),
  { ssr: false }
);

const loadProduct3DViewer = () => import("@/components/Product3DViewer");

const Product3DViewer = dynamic(
  () => loadProduct3DViewer().then((mod) => mod.Product3DViewer),
  {
    ssr: false,
    loading: () => (
      <div className="h-[250px] sm:h-[340px] lg:h-[400px] w-full rounded-2xl border border-violet-500/30 bg-[#0B0C10] flex flex-col items-center justify-center gap-2 text-xs text-gray-300">
        <Loader2 className="w-6 h-6 animate-spin text-violet-400" aria-hidden="true" />
        <span>Loading interactive 3D engine...</span>
      </div>
    ),
  }
);

interface ProductsShowcaseProps {
  products: ProductItem[];
  paymentSettings?: PaymentSettings;
}

const AVAILABILITY_LABEL: Record<ProductItem["availability"], string> = {
  in_stock: "In Stock",
  made_to_order: "Made to Order",
  enterprise_quote: "Ready to Buy",
};

export function ProductsShowcase({
  products,
  paymentSettings,
}: ProductsShowcaseProps) {
  const { user } = useAuth();
  const { openGallery } = useImageLightbox();
  const payment = useMemo(
    () => sanitizePaymentSettings(paymentSettings || DEFAULT_PAYMENT_SETTINGS),
    [paymentSettings]
  );
  const shippingCharge = payment.shippingChargeInr;
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedQuery = useDebouncedValue(searchQuery, 200);
  const [activeProduct, setActiveProduct] = useState<ProductItem | null>(null);
  const [buyingProduct, setBuyingProduct] = useState<ProductItem | null>(null);
  const [viewMode, setViewMode] = useState<"3d" | "images">("images");
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [selectedCategory, debouncedQuery]);

  const categories = useMemo(() => {
    const set = new Set<string>(["All"]);
    products.forEach((p) => {
      if (p.category) set.add(p.category);
    });
    return Array.from(set);
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch =
        selectedCategory === "All" ||
        (p.category || "").toLowerCase() === selectedCategory.toLowerCase();
      if (!catMatch) return false;
      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (p.category || "").toLowerCase().includes(q) ||
        (p.tagline || "").toLowerCase().includes(q) ||
        (p.sku || "").toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, debouncedQuery]);

  function getResponsiveCollapseClass(index: number): string {
    if (expanded) return "";
    if (index < 2) return "";
    if (index === 2) return "hidden sm:block";
    if (index === 3) return "hidden lg:block";
    return "hidden";
  }

  const productsGridClass =
    filteredProducts.length === 1
      ? "grid grid-cols-1 max-w-xs mx-auto gap-2 sm:gap-2.5"
      : filteredProducts.length === 2
        ? "grid grid-cols-2 max-w-xl mx-auto gap-2 sm:gap-2.5"
        : filteredProducts.length === 3
          ? "grid grid-cols-2 sm:grid-cols-3 max-w-4xl mx-auto gap-2 sm:gap-2.5"
          : "grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-2.5";

  function openProductModal(product: ProductItem) {
    setActiveProduct(product);
    setActiveImageIndex(0);
    setViewMode(product.model3dUrl ? "3d" : "images");
  }

  return (
    <section
      id="products"
      className="scroll-mt-12 sm:scroll-mt-14 py-4 sm:py-6 lg:py-7 border-b border-[var(--of-hairline)] bg-[var(--of-surface-1)]/60"
    >
      <div className="mx-auto max-w-6xl px-2.5 sm:px-5 lg:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-1.5 sm:gap-2.5 mb-3 sm:mb-4">
          <div>
            <span className="text-[9px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-violet-400">
              Our Products
            </span>
            <h2 className="mt-0.5 sm:mt-1 font-display text-sm sm:text-lg lg:text-xl font-bold text-white text-balance">
              Ready-to-Deploy Products
            </h2>
            <p className="mt-0.5 sm:mt-1 max-w-2xl text-[10px] sm:text-xs text-gray-300">
              Tap any product to explore specifications, full-size photos, and
              interactive 3D previews.
            </p>
          </div>
          {user?.role === "admin" && (
            <Link
              href="/admin?tab=products"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-lg sm:rounded-xl border border-violet-500/40 bg-violet-500/10 text-[11px] sm:text-xs font-semibold text-violet-200 hover:bg-violet-500/20 transition self-start"
            >
              Manage Products
              <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {/* Dynamic Category Filters + Debounced Search */}
        {products.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3 mb-3 sm:mb-5">
            {categories.length > 1 ? (
              <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar sm:flex-wrap -mx-3 px-3 sm:mx-0 sm:px-0 pb-1">
                {categories.map((category) => {
                  const active = selectedCategory === category;
                  return (
                    <button
                      key={category}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setSelectedCategory(category)}
                      className={`shrink-0 min-h-[34px] px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-md text-[11px] sm:text-xs font-semibold border transition cursor-pointer ${
                        active
                          ? "border-violet-500 bg-violet-600 text-white shadow-[0_0_14px_rgba(124,58,237,0.3)]"
                          : "border-[var(--of-hairline)] bg-[var(--of-surface-1)] text-gray-300 hover:text-white hover:bg-[var(--of-surface-2)] hover:border-[var(--of-hairline-strong)]"
                      }`}
                    >
                      {category}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div />
            )}
            <div className="relative w-full sm:w-64 shrink-0">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search products"
                placeholder="Search products or SKU..."
                className="w-full rounded-md border border-[var(--of-hairline)] bg-[var(--of-surface-1)] pl-8 pr-8 py-1.5 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear product search"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[var(--of-hairline-strong)] bg-[var(--of-surface-1)] p-6 sm:p-10 text-center space-y-2">
            <Package className="w-7 h-7 sm:w-9 sm:h-9 text-violet-400 mx-auto" />
            <h3 className="font-display text-base sm:text-xl font-semibold text-white">
              {products.length === 0
                ? "Product Catalog Coming Soon"
                : debouncedQuery.trim()
                  ? `No Products Matching "${debouncedQuery.trim()}"`
                  : `No Products in "${selectedCategory}" Yet`}
            </h3>
            <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
              {products.length === 0
                ? 'Our hardware and digital product line is being updated. Reach out via "Hire Us" for custom requirements.'
                : "Try clearing the search query or selecting another product category."}
            </p>
            {(selectedCategory !== "All" || searchQuery.trim()) && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory("All");
                    setSearchQuery("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-4 py-2 text-xs font-medium text-white cursor-pointer"
                >
                  Reset Filters
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className={productsGridClass}>
              {filteredProducts.map((product, productIdx) => {
              const primaryImage = product.images?.[0];

              const productLightboxItems = (product.images || []).map((url, idx) => ({
                url,
                title: product.name,
                caption:
                  product.images.length > 1
                    ? `${product.category} · Image ${idx + 1} of ${product.images.length}`
                    : product.tagline,
              }));

              return (
                <article
                  key={product.id}
                  className={`group h-full ${getResponsiveCollapseClass(productIdx)}`}
                >
                  <SpotlightCard
                    spotlightColor="var(--of-accent)"
                    intensity={0.14}
                    spotlightSize={260}
                    borderGlow={0.55}
                    className="h-full p-0 transition duration-200 flex flex-col justify-between"
                    style={
                      {
                        borderRadius: "var(--of-card-radius)",
                        "--spotlight-card-surface": "var(--of-surface-1)",
                        "--spotlight-card-border": "var(--of-hairline)",
                        "--spotlight-card-shadow": "0 18px 42px -20px rgba(0, 0, 0, 0.7)",
                      } as CSSProperties
                    }
                  >
                    <div className="w-full relative aspect-[16/10] bg-[#06070A] overflow-hidden border-b border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => openProductModal(product)}
                        onMouseEnter={() => {
                          if (product.model3dUrl) void loadProduct3DViewer();
                        }}
                        onFocus={() => {
                          if (product.model3dUrl) void loadProduct3DViewer();
                        }}
                        aria-label={`Inspect ${product.name}`}
                        className="w-full h-full flex items-center justify-center p-1.5 sm:p-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-inset"
                      >
                        {primaryImage && !brokenImages[primaryImage] ? (
                          <img
                            src={getAutoResizedImageUrl(primaryImage, 900)}
                            alt={product.name}
                            loading="lazy"
                            decoding="async"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [primaryImage]: true,
                              }))
                            }
                            className="w-full h-full object-contain group-hover:scale-[1.03] motion-reduce:group-hover:scale-100 transition duration-500"
                          />
                        ) : product.model3dUrl ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-violet-950/40 via-[#11131A] to-[#0B0C10] px-2 text-center">
                            <Box className="w-7 h-7 sm:w-10 sm:h-10 text-violet-400" aria-hidden="true" />
                            <span className="text-[10px] sm:text-xs font-mono text-violet-200">
                              3D Model Ready
                            </span>
                          </div>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center text-gray-400 gap-1.5">
                            <Package className="w-6 h-6 sm:w-8 sm:h-8 text-violet-500/50" aria-hidden="true" />
                            <span className="text-[10px] sm:text-[11px] font-mono uppercase tracking-wider text-gray-400">
                              {product.category}
                            </span>
                          </div>
                        )}
                      </button>

                      <span className="pointer-events-none absolute left-2 top-2 rounded-full bg-[#0B0C10]/85 backdrop-blur-md border border-white/10 px-2 py-0.5 text-[9px] sm:text-[10px] font-medium text-violet-300 truncate max-w-[95px] sm:max-w-[140px]">
                        {product.category}
                      </span>

                      {product.model3dUrl && (
                        <span className="pointer-events-none absolute right-2 top-2 inline-flex items-center gap-0.5 rounded-full bg-violet-600/90 border border-violet-400/50 px-1.5 py-0.5 text-[9px] font-semibold text-white shadow-[0_0_16px_rgba(124,58,237,0.5)]">
                          <Box className="w-2.5 h-2.5" aria-hidden="true" />
                          <span>3D</span>
                        </span>
                      )}

                      {product.images?.length > 1 && (
                        <span className="pointer-events-none absolute left-2 bottom-2 inline-flex items-center gap-1 rounded-full bg-[#0B0C10]/85 backdrop-blur-md border border-white/10 px-1.5 py-0.5 text-[9px] font-medium text-gray-200">
                          <ImageIcon className="w-2.5 h-2.5 text-violet-300" aria-hidden="true" />
                          <span>{product.images.length}</span>
                        </span>
                      )}

                      {primaryImage && !brokenImages[primaryImage] && (
                        <button
                          type="button"
                          onClick={() => openGallery(productLightboxItems, 0)}
                          aria-label={`View ${product.name} image in full size`}
                          title="View Full Size"
                          className="absolute right-2 bottom-2 z-10 inline-flex items-center gap-1 rounded-full border border-white/20 bg-black/75 hover:bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-medium text-white backdrop-blur-md shadow-lg transition cursor-pointer"
                        >
                          <Maximize2 className="w-2.5 h-2.5" aria-hidden="true" />
                          <span className="hidden sm:inline">Full Size</span>
                        </button>
                      )}
                    </div>

                    <div className="w-full flex-1 flex flex-col justify-between">
                      <button
                        type="button"
                        onClick={() => openProductModal(product)}
                        onMouseEnter={() => {
                          if (product.model3dUrl) void loadProduct3DViewer();
                        }}
                        onFocus={() => {
                          if (product.model3dUrl) void loadProduct3DViewer();
                        }}
                        className="w-full flex-1 p-2 sm:p-2.5 space-y-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-inset"
                      >
                        <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px]">
                          <span className="hidden sm:inline font-mono text-gray-400 truncate">
                            {product.sku ? `SKU: ${product.sku}` : "Direct Buy"}
                          </span>
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 font-medium text-emerald-300 shrink-0 truncate">
                            {AVAILABILITY_LABEL[product.availability] || "Ready"}
                          </span>
                        </div>

                        <h3 className="font-display text-[11px] sm:text-sm font-bold text-white group-hover:text-violet-200 transition line-clamp-2">
                          {product.name}
                        </h3>

                        <p className="text-[10px] sm:text-xs text-gray-400 line-clamp-1 sm:line-clamp-2 leading-snug sm:leading-relaxed">
                          {product.tagline}
                        </p>
                      </button>

                      <div className="w-full px-2 pb-2 pt-1.5 sm:px-2.5 sm:pb-2.5 sm:pt-1.5 flex items-center justify-between gap-1.5 border-t border-[var(--of-hairline)]">
                        <div className="min-w-0">
                          <span className="block text-[11px] sm:text-xs font-bold text-white tabular-nums truncate">
                            {product.price || "INR"}
                          </span>
                          <span className="block text-[9px] sm:text-[10px] text-emerald-300 tabular-nums truncate">
                            {shippingCharge > 0
                              ? `+ ${formatInr(shippingCharge)} shipping`
                              : "Free shipping"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setBuyingProduct(product)}
                          className="inline-flex items-center gap-1 rounded-lg bg-violet-600 hover:bg-violet-500 px-2.5 py-1.5 text-[10px] sm:text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
                        >
                          <ShoppingBag className="w-3 h-3" aria-hidden="true" />
                          <span>Buy Now</span>
                        </button>
                      </div>
                    </div>
                  </SpotlightCard>
                </article>
              );
            })}
            </div>
            {filteredProducts.length > 2 && (
              <ShowcaseExpandBar
                expanded={expanded}
                totalCount={filteredProducts.length}
                responsiveCounts={{ mobile: 2, tablet: 3, desktop: 4 }}
                itemLabel="Products"
                sectionId="products"
                onToggle={() => setExpanded((prev) => !prev)}
              />
            )}
          </>
        )}
      </div>

      {/* Product 3D & Enterprise Gallery Modal */}
      <ModalDialog
        open={Boolean(activeProduct)}
        onClose={() => setActiveProduct(null)}
        titleId="product-modal-title"
        closeLabel="Close product modal"
        maxWidthClass="max-w-4xl"
      >
        {activeProduct && (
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
                <h3
                  id="product-modal-title"
                  className="font-display text-2xl sm:text-3xl font-bold text-white"
                >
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
                        aria-pressed={viewMode === "3d"}
                        onClick={() => setViewMode("3d")}
                        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          viewMode === "3d"
                            ? "bg-violet-600 text-white"
                            : "text-gray-400 hover:text-white"
                        }`}
                      >
                        <Box className="w-3.5 h-3.5" aria-hidden="true" />
                        Interactive 3D
                      </button>
                      <button
                        type="button"
                        aria-pressed={viewMode === "images"}
                        onClick={() => setViewMode("images")}
                        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 sm:py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                          viewMode === "images"
                            ? "bg-violet-600 text-white"
                            : "text-gray-400 hover:text-white"
                        }`}
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                        Images ({activeProduct.images.length})
                      </button>
                    </div>
                  )}

                  {viewMode === "3d" && activeProduct.model3dUrl ? (
                    <SectionErrorBoundary
                      sectionName="3D Product Viewer"
                      compact
                      onRetry={() => setViewMode("3d")}
                    >
                      <Product3DViewer
                        url={activeProduct.model3dUrl}
                        format={activeProduct.model3dFormat}
                        alt={activeProduct.name}
                        className="h-[250px] sm:h-[340px] lg:h-[400px] w-full"
                      />
                    </SectionErrorBoundary>
                  ) : activeProduct.images?.length > 0 ? (
                    <div className="space-y-3">
                      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#06070A] min-h-[180px] max-h-[65dvh] flex items-center justify-center">
                        <AutoResizeImage
                          src={activeProduct.images[activeImageIndex]}
                          alt={activeProduct.name}
                          caption={
                            activeProduct.images.length > 1
                              ? `${activeProduct.category} · Image ${activeImageIndex + 1} of ${activeProduct.images.length}`
                              : activeProduct.tagline
                          }
                          gallery={activeProduct.images.map((imgUrl, idx) => ({
                            url: imgUrl,
                            title: activeProduct.name,
                            caption:
                              activeProduct.images.length > 1
                                ? `${activeProduct.category} · Image ${idx + 1} of ${activeProduct.images.length}`
                                : activeProduct.tagline,
                          }))}
                          galleryIndex={activeImageIndex}
                          fitMode="fluid"
                          containerClassName="w-full"
                          imgClassName="max-h-[65dvh]"
                          expandLabel="Full Size Display"
                          expandButtonPosition="top-right"
                        />
                      </div>
                      {activeProduct.images.length > 1 && (
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                          {activeProduct.images.map((imgUrl, idx) => (
                            <button
                              key={`${imgUrl}-${idx}`}
                              type="button"
                              aria-label={`View image ${idx + 1}`}
                              aria-pressed={idx === activeImageIndex}
                              onClick={() => setActiveImageIndex(idx)}
                              className={`w-20 h-14 rounded-xl overflow-hidden border bg-[#06070A] flex items-center justify-center transition shrink-0 cursor-pointer ${
                                idx === activeImageIndex
                                  ? "border-violet-500 ring-2 ring-violet-500/40"
                                  : "border-white/10 opacity-70 hover:opacity-100"
                              }`}
                            >
                              <img
                                src={getAutoResizedImageUrl(imgUrl, 320)}
                                alt={`${activeProduct.name} ${idx + 1}`}
                                loading="lazy"
                                decoding="async"
                                className="w-full h-full object-contain"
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
                          <CheckCircle2 className="w-4 h-4 text-violet-400 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{spec}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-gray-400">
                      Contact our engineering team for full datasheet &amp; enterprise
                      deployment options.
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-gray-400">Direct Buy Price (INR)</p>
                  <p className="font-display text-lg font-bold text-white tabular-nums">
                    {activeProduct.price || "₹—"}
                    <span className="ml-2 text-xs font-medium text-emerald-300">
                      {shippingCharge > 0
                        ? `+ ${formatInr(shippingCharge)} shipping`
                        : "Free shipping"}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const selected = activeProduct;
                    setActiveProduct(null);
                    setBuyingProduct(selected);
                  }}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                  {(() => {
                    const parsedPrice = parseInrPrice(activeProduct.price);
                    return parsedPrice !== null
                      ? `Buy Now · ${formatInr(parsedPrice + shippingCharge)}`
                      : "Buy Now";
                  })()}
                </button>
              </div>
          </div>
        )}
      </ModalDialog>

      <BuyProductModal
        open={Boolean(buyingProduct)}
        onClose={() => setBuyingProduct(null)}
        product={buyingProduct}
        paymentSettings={payment}
      />
    </section>
  );
}
