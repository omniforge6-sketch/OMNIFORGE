"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  IndianRupee,
  Loader2,
  MapPin,
  Package,
  Phone,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { AdminSaveBar } from "@/components/admin/AdminSaveBar";
import { CloudinaryUploadButton } from "@/components/CloudinaryUploadButton";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { authFetch } from "@/lib/api-client";
import { getAutoResizedImageUrl } from "@/lib/image-resize";
import {
  DEFAULT_PAYMENT_SETTINGS,
  formatInr,
  isValidUpiId,
  sanitizePaymentSettings,
} from "@/lib/payment";
import { usePendingUploads } from "@/lib/pending-uploads";
import type {
  ProductOrderItem,
  ProductOrderStatus,
  SiteSettings,
} from "@/types/domain";

interface AdminPaymentsManagerProps {
  settings: SiteSettings;
  orders: ProductOrderItem[];
  onRefresh: () => Promise<void>;
}

const ORDER_STATUS_META: Record<
  ProductOrderStatus,
  { label: string; badge: string }
> = {
  pending_verification: {
    label: "Pending Check",
    badge: "border-amber-500/40 bg-amber-500/15 text-amber-200",
  },
  paid: {
    label: "Paid / Confirmed",
    badge: "border-emerald-500/40 bg-emerald-500/15 text-emerald-300",
  },
  shipped: {
    label: "Shipped",
    badge: "border-sky-500/40 bg-sky-500/15 text-sky-200",
  },
  delivered: {
    label: "Delivered",
    badge: "border-violet-500/40 bg-violet-500/15 text-violet-200",
  },
  cancelled: {
    label: "Cancelled",
    badge: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  },
};

export function AdminPaymentsManager({
  settings,
  orders,
  onRefresh,
}: AdminPaymentsManagerProps) {
  const toast = useToast();
  const { queueFiles, discardPreview, clearAll, commitUploads } = usePendingUploads();

  const initialPay = useMemo(
    () => sanitizePaymentSettings(settings.payment || DEFAULT_PAYMENT_SETTINGS),
    [settings.payment]
  );

  const [upiEnabled, setUpiEnabled] = useState(initialPay.upiEnabled);
  const [upiId, setUpiId] = useState(initialPay.upiId);
  const [upiPayeeName, setUpiPayeeName] = useState(initialPay.upiPayeeName);
  const [shippingChargeInr, setShippingChargeInr] = useState(
    String(initialPay.shippingChargeInr)
  );
  const [upiQrUrl, setUpiQrUrl] = useState(initialPay.upiQrUrl || "");
  const [upiQrPublicId, setUpiQrPublicId] = useState(initialPay.upiQrPublicId || "");
  const [instructions, setInstructions] = useState(initialPay.instructions || "");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState("");
  const [error, setError] = useState("");

  // Order management state
  const [statusFilter, setStatusFilter] = useState<"all" | ProductOrderStatus>("all");
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (dirty) return;
    setUpiEnabled(initialPay.upiEnabled);
    setUpiId(initialPay.upiId);
    setUpiPayeeName(initialPay.upiPayeeName);
    setShippingChargeInr(String(initialPay.shippingChargeInr));
    setUpiQrUrl(initialPay.upiQrUrl || "");
    setUpiQrPublicId(initialPay.upiQrPublicId || "");
    setInstructions(initialPay.instructions || "");
  }, [initialPay, dirty]);

  function markDirty() {
    if (!dirty) setDirty(true);
    setBanner("");
    setError("");
  }

  function handleReset() {
    clearAll();
    setUpiEnabled(initialPay.upiEnabled);
    setUpiId(initialPay.upiId);
    setUpiPayeeName(initialPay.upiPayeeName);
    setShippingChargeInr(String(initialPay.shippingChargeInr));
    setUpiQrUrl(initialPay.upiQrUrl || "");
    setUpiQrPublicId(initialPay.upiQrPublicId || "");
    setInstructions(initialPay.instructions || "");
    setDirty(false);
    setBanner("");
    setError("");
  }

  async function handleSaveSettings(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError("");
    setBanner("");

    const trimmedUpi = upiId.trim();
    if (trimmedUpi && !isValidUpiId(trimmedUpi)) {
      setError("Enter a valid UPI ID (for example: yourname@okaxis or omniforge@ybl).");
      return;
    }

    const parsedShipping = Number(shippingChargeInr);
    if (!Number.isFinite(parsedShipping) || parsedShipping < 0 || parsedShipping > 100_000) {
      setError("Shipping charge must be between ₹0 and ₹1,00,000.");
      return;
    }

    setSaving(true);
    try {
      const committed = await commitUploads([upiQrUrl]);
      const resolvedQrUrl = upiQrUrl.startsWith("blob:")
        ? committed.resolveUrl(upiQrUrl)
        : upiQrUrl.trim();
      const resolvedQrPublicId =
        committed.getPublicId(upiQrUrl) || upiQrPublicId || undefined;

      const res = await authFetch("/api/admin/settings", {
        method: "PATCH",
        body: JSON.stringify({
          payment: {
            upiEnabled,
            upiId: trimmedUpi,
            upiPayeeName: upiPayeeName.trim() || "OMNIFORGE",
            shippingChargeInr: Math.round(parsedShipping),
            upiQrUrl: resolvedQrUrl,
            ...(resolvedQrPublicId ? { upiQrPublicId: resolvedQrPublicId } : {}),
            instructions: instructions.trim(),
          },
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        await committed.rollback();
        throw new Error(data.error || "Failed to save payment settings.");
      }

      committed.commitCleanup();
      setUpiQrUrl(resolvedQrUrl);
      setUpiQrPublicId(resolvedQrPublicId || "");
      setDirty(false);
      setBanner("Payment settings saved! Direct Buy checkout is updated live.");
      toast.success("Payment settings saved", trimmedUpi || "Shipping updated");
      await onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not save payment settings.";
      setError(msg);
      toast.error("Save failed", msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdateOrder(
    orderId: string,
    updates: { status?: ProductOrderStatus; adminNote?: string }
  ) {
    setBusyOrderId(orderId);
    try {
      const res = await authFetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        body: JSON.stringify(updates),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to update order.");
      toast.success("Order updated", updates.status ? `Status: ${updates.status}` : "Note saved");
      await onRefresh();
    } catch (err) {
      toast.error(
        "Update failed",
        err instanceof Error ? err.message : "Unable to update order."
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  async function handleDeleteOrder(order: ProductOrderItem) {
    if (
      !window.confirm(
        `Delete order ${order.orderCode} (${order.customerName})? This cannot be undone.`
      )
    ) {
      return;
    }
    setBusyOrderId(order.id);
    try {
      const res = await authFetch(`/api/orders/${order.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete order.");
      toast.success("Order deleted", order.orderCode);
      await onRefresh();
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof Error ? err.message : "Unable to delete order."
      );
    } finally {
      setBusyOrderId(null);
    }
  }

  const filteredOrders = useMemo(
    () =>
      statusFilter === "all"
        ? orders
        : orders.filter((o) => o.status === statusFilter),
    [orders, statusFilter]
  );

  const previewShipping = Math.max(0, Math.round(Number(shippingChargeInr) || 0));

  return (
    <div className="space-y-6">
      {/* 1. Payment Page & UPI Settings */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white flex items-center gap-2">
              <IndianRupee className="w-5 h-5 text-violet-400" aria-hidden="true" />
              UPI Payment Page Settings
            </h2>
            <p className="text-xs sm:text-sm text-gray-400 mt-1">
              Manage your UPI ID, payee name, QR code, and shipping charge shown on
              every product&apos;s Direct Buy checkout.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0C10] px-3 py-2 text-xs font-medium text-gray-200 cursor-pointer">
            <input
              type="checkbox"
              checked={upiEnabled}
              onChange={(e) => {
                setUpiEnabled(e.target.checked);
                markDirty();
              }}
              className="rounded border-white/20 accent-violet-600"
            />
            Direct Buy Enabled
          </label>
        </div>

        {error && (
          <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
            {error}
          </div>
        )}
        {banner && (
          <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            {banner}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="pay-upi-id" className="block text-xs font-medium text-gray-300 mb-1.5">
              UPI ID (VPA)
            </label>
            <input
              id="pay-upi-id"
              type="text"
              value={upiId}
              onChange={(e) => {
                setUpiId(e.target.value);
                markDirty();
              }}
              placeholder="e.g., omniforge@ybl"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm font-mono text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-gray-400">
              Buyers copy or pay directly to this UPI ID.
            </p>
          </div>

          <div>
            <label htmlFor="pay-payee-name" className="block text-xs font-medium text-gray-300 mb-1.5">
              Payee / Account Name
            </label>
            <input
              id="pay-payee-name"
              type="text"
              value={upiPayeeName}
              onChange={(e) => {
                setUpiPayeeName(e.target.value);
                markDirty();
              }}
              placeholder="OMNIFORGE"
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="pay-shipping" className="block text-xs font-medium text-gray-300 mb-1.5">
              Shipping Charge (INR ₹)
            </label>
            <input
              id="pay-shipping"
              type="number"
              min={0}
              max={100000}
              step={1}
              value={shippingChargeInr}
              onChange={(e) => {
                setShippingChargeInr(e.target.value);
                markDirty();
              }}
              className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm tabular-nums text-white focus:border-violet-500 focus:outline-none"
            />
            <p className="mt-1 text-[11px] text-emerald-300">
              Shown as:{" "}
              {previewShipping > 0
                ? `+ ${formatInr(previewShipping)} shipping`
                : "Free shipping"}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div>
              <label htmlFor="pay-instructions" className="block text-xs font-medium text-gray-300 mb-1.5">
                Checkout Payment Instructions
              </label>
              <textarea
                id="pay-instructions"
                rows={3}
                value={instructions}
                onChange={(e) => {
                  setInstructions(e.target.value);
                  markDirty();
                }}
                placeholder="Pay via GPay, PhonePe, Paytm, or BHIM and enter your UTR number below."
                className="w-full rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2.5 text-sm text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="pay-qr-url" className="block text-xs font-medium text-gray-300">
                UPI QR Code Image (Optional)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="pay-qr-url"
                  type="text"
                  value={upiQrUrl}
                  onChange={(e) => {
                    setUpiQrUrl(e.target.value);
                    setUpiQrPublicId("");
                    markDirty();
                  }}
                  placeholder="https://... or upload QR screenshot"
                  className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#0B0C10] px-3.5 py-2 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                />
                <CloudinaryUploadButton
                  folder="payment-qr"
                  accept="image/*"
                  label="Upload QR"
                  onQueueFiles={queueFiles}
                  onQueued={(items) => {
                    const first = items[0];
                    if (first) {
                      if (upiQrUrl.startsWith("blob:")) discardPreview(upiQrUrl);
                      setUpiQrUrl(first.previewUrl);
                      setUpiQrPublicId("");
                      markDirty();
                    }
                  }}
                />
                {upiQrUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (upiQrUrl.startsWith("blob:")) discardPreview(upiQrUrl);
                      setUpiQrUrl("");
                      setUpiQrPublicId("");
                      markDirty();
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-300 hover:bg-rose-500/20 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Live Checkout Preview */}
          <div className="lg:col-span-5 rounded-2xl border border-violet-500/30 bg-[#0B0C10] p-4 space-y-2.5">
            <p className="text-[10px] font-mono uppercase tracking-wider text-violet-300">
              Checkout Preview
            </p>
            <div className="text-xs space-y-1 text-gray-300">
              <div className="flex justify-between">
                <span>Sample Product</span>
                <span className="tabular-nums">₹1,499</span>
              </div>
              <div className="flex justify-between">
                <span>Shipping</span>
                <span className="tabular-nums text-emerald-300">
                  {previewShipping > 0
                    ? `+ ${formatInr(previewShipping)}`
                    : "Free"}
                </span>
              </div>
              <div className="flex justify-between pt-1 border-t border-white/10 font-bold text-white">
                <span>Total Payable</span>
                <span className="tabular-nums">{formatInr(1499 + previewShipping)}</span>
              </div>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#11131A] px-3 py-2">
              <p className="text-[10px] text-gray-400">UPI ID · {upiPayeeName || "OMNIFORGE"}</p>
              <p className="text-xs font-mono text-white truncate">
                {upiId.trim() || "Not set yet — enter your UPI ID"}
              </p>
            </div>
            {upiQrUrl && (
              <div className="flex justify-center pt-1">
                <div className="rounded-xl bg-white p-2">
                  <img
                    src={
                      upiQrUrl.startsWith("blob:")
                        ? upiQrUrl
                        : getAutoResizedImageUrl(upiQrUrl, 240)
                    }
                    alt="UPI QR Preview"
                    className="w-24 h-24 object-contain"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-white/[0.06]">
          {dirty && (
            <Button
              type="button"
              variant="secondary"
              size="md"
              disabled={saving}
              onClick={handleReset}
            >
              Reset
            </Button>
          )}
          <Button type="submit" variant="primary" size="md" loading={saving}>
            {!saving && <Save className="w-4 h-4" aria-hidden="true" />}
            {saving ? "Saving..." : "Save Payment Settings"}
          </Button>
        </div>

        <AdminSaveBar
          dirty={dirty}
          saving={saving}
          buttonLabel="Save Payment Settings"
          savedMessage={banner}
          errorMessage={error}
          onSave={() => void handleSaveSettings()}
        />
      </form>

      {/* 2. Incoming Product Orders */}
      <div className="rounded-3xl border border-white/[0.08] bg-[#11131A] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Package className="w-5 h-5 text-violet-400" aria-hidden="true" />
              Direct Buy Orders ({orders.length})
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Verify buyer UTR numbers against your UPI app, then mark orders Paid / Shipped.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All"],
                ["pending_verification", "Pending"],
                ["paid", "Paid"],
                ["shipped", "Shipped"],
                ["delivered", "Delivered"],
                ["cancelled", "Cancelled"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition cursor-pointer ${
                  statusFilter === key
                    ? "border-violet-500 bg-violet-600 text-white"
                    : "border-white/10 bg-[#0B0C10] text-gray-300 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredOrders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/15 bg-[#0B0C10] p-8 text-center space-y-1.5">
            <Package className="w-7 h-7 text-violet-400/70 mx-auto" aria-hidden="true" />
            <p className="text-sm font-semibold text-white">No Orders Yet</p>
            <p className="text-xs text-gray-400">
              When customers click &ldquo;Buy Now&rdquo; and submit their UPI UTR, orders appear here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredOrders.map((order) => {
              const meta = ORDER_STATUS_META[order.status] || ORDER_STATUS_META.pending_verification;
              const isBusy = busyOrderId === order.id;
              const noteValue =
                draftNotes[order.id] !== undefined
                  ? draftNotes[order.id]
                  : order.adminNote || "";

              return (
                <div
                  key={order.id}
                  className="rounded-2xl border border-white/[0.08] bg-[#0B0C10] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-violet-300">
                          {order.orderCode}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${meta.badge}`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[11px] text-gray-400">
                          {new Date(order.createdAt).toLocaleString("en-IN")}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-white">
                        {order.productName} × {order.quantity}
                      </p>
                      <p className="text-xs text-gray-300 tabular-nums">
                        {formatInr(order.unitPriceInr * order.quantity)} +{" "}
                        {formatInr(order.shippingInr)} shipping ={" "}
                        <strong className="text-emerald-300">
                          {formatInr(order.totalInr)}
                        </strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        aria-label={`Order status for ${order.orderCode}`}
                        disabled={isBusy}
                        value={order.status}
                        onChange={(e) =>
                          void handleUpdateOrder(order.id, {
                            status: e.target.value as ProductOrderStatus,
                          })
                        }
                        className="rounded-xl border border-white/15 bg-[#11131A] px-2.5 py-1.5 text-xs text-white focus:border-violet-500 focus:outline-none"
                      >
                        <option value="pending_verification">Pending Check</option>
                        <option value="paid">Paid / Confirmed</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                        <option value="cancelled">Cancelled</option>
                      </select>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteOrder(order)}
                        aria-label={`Delete order ${order.orderCode}`}
                        className="p-2 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 cursor-pointer disabled:opacity-40"
                      >
                        {isBusy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-white/[0.06] bg-[#11131A] p-3 space-y-1">
                      <p className="font-semibold text-white">{order.customerName}</p>
                      <a
                        href={`tel:${order.customerMobile}`}
                        className="inline-flex items-center gap-1.5 text-violet-300 hover:underline"
                      >
                        <Phone className="w-3 h-3" aria-hidden="true" />
                        {order.customerMobile}
                      </a>
                      <p className="text-gray-300 flex items-start gap-1.5">
                        <MapPin className="w-3 h-3 mt-0.5 shrink-0 text-gray-400" aria-hidden="true" />
                        <span>
                          {order.address} — <strong className="text-white">Pin: {order.pinCode}</strong>
                        </span>
                      </p>
                    </div>

                    <div className="rounded-xl border border-white/[0.06] bg-[#11131A] p-3 space-y-1">
                      <p className="text-[10px] uppercase tracking-wider text-gray-400">
                        UPI Payment Reference
                      </p>
                      <p className="font-mono text-sm font-bold text-emerald-300">
                        UTR: {order.upiTransactionRef}
                      </p>
                      <p className="text-[11px] text-gray-400">
                        Paid to: <span className="font-mono text-gray-200">{order.upiIdUsed}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [order.id]: e.target.value }))
                      }
                      placeholder="Admin note / tracking ID (optional)..."
                      className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-[#11131A] px-3 py-1.5 text-xs text-white placeholder:text-gray-400 focus:border-violet-500 focus:outline-none"
                    />
                    <Button
                      variant="secondary"
                      size="xs"
                      disabled={isBusy || noteValue === (order.adminNote || "")}
                      onClick={() =>
                        void handleUpdateOrder(order.id, { adminNote: noteValue })
                      }
                    >
                      Save Note
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
