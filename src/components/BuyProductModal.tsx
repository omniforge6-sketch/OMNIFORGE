"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  IndianRupee,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
} from "lucide-react";
import { ModalDialog } from "@/components/ModalDialog";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/context/ToastContext";
import { getAutoResizedImageUrl } from "@/lib/image-resize";
import {
  buildUpiPaymentUri,
  DEFAULT_PAYMENT_SETTINGS,
  formatInr,
  isValidIndianMobile,
  isValidPinCode,
  isValidUpiTransactionRef,
  parseInrPrice,
  sanitizePaymentSettings,
} from "@/lib/payment";
import type { PaymentSettings, ProductItem } from "@/types/domain";

interface BuyProductModalProps {
  open: boolean;
  onClose: () => void;
  product: ProductItem | null;
  paymentSettings?: PaymentSettings;
}

interface OrderConfirmation {
  orderCode: string;
  productName: string;
  quantity: number;
  unitPriceInr: number;
  shippingInr: number;
  totalInr: number;
}

export function BuyProductModal({
  open,
  onClose,
  product,
  paymentSettings,
}: BuyProductModalProps) {
  const toast = useToast();
  const payment = useMemo(
    () => sanitizePaymentSettings(paymentSettings || DEFAULT_PAYMENT_SETTINGS),
    [paymentSettings]
  );

  const [quantity, setQuantity] = useState(1);
  const [customerName, setCustomerName] = useState("");
  const [customerMobile, setCustomerMobile] = useState("");
  const [address, setAddress] = useState("");
  const [pinCode, setPinCode] = useState("");
  const [upiTransactionRef, setUpiTransactionRef] = useState("");
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [organizationUrl, setOrganizationUrl] = useState("");
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReset, setCaptchaReset] = useState(0);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{
    customerName?: string;
    customerMobile?: string;
    address?: string;
    pinCode?: string;
    upiTransactionRef?: string;
  }>({});
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  const submitIdemKeyRef = useRef<string>("");
  const formStartedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!open) {
      setQuantity(1);
      setUpiTransactionRef("");
      setCopiedUpi(false);
      setOrganizationUrl("");
      setCaptchaToken("");
      setError("");
      setFieldErrors({});
      setConfirmation(null);
      submitIdemKeyRef.current = "";
      return;
    }
    formStartedAtRef.current = Date.now();
  }, [open, product?.id]);

  const unitPriceInr = product ? parseInrPrice(product.price) : null;
  const shippingInr = payment.shippingChargeInr;
  const subtotalInr = unitPriceInr !== null ? unitPriceInr * quantity : 0;
  const totalInr = unitPriceInr !== null ? subtotalInr + shippingInr : 0;
  const canPayWithUpi =
    payment.upiEnabled && Boolean(payment.upiId) && unitPriceInr !== null;

  const upiDeepLink = useMemo(() => {
    if (!canPayWithUpi || !product) return "";
    return buildUpiPaymentUri({
      upiId: payment.upiId,
      payeeName: payment.upiPayeeName,
      amountInr: totalInr,
      note: `${product.name} x${quantity}`,
    });
  }, [canPayWithUpi, payment.upiId, payment.upiPayeeName, product, quantity, totalInr]);

  if (!open || !product) return null;

  async function handleCopyUpi() {
    if (!payment.upiId) return;
    try {
      await navigator.clipboard.writeText(payment.upiId);
      setCopiedUpi(true);
      toast.success("UPI ID copied", payment.upiId);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      toast.error("Could not copy", "Select and copy the UPI ID manually.");
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    setError("");

    if (!canPayWithUpi) {
      setError(
        !payment.upiEnabled
          ? "Direct buy checkout is temporarily paused."
          : !payment.upiId
            ? "UPI payment ID is not set yet. Please contact the admin."
            : "This product needs a valid INR price before checkout."
      );
      return;
    }

    const nextErrors: typeof fieldErrors = {};
    if (!customerName.trim() || customerName.trim().length < 2) {
      nextErrors.customerName = "Enter your full name.";
    }
    if (!isValidIndianMobile(customerMobile)) {
      nextErrors.customerMobile = "Enter a valid 10-digit mobile number.";
    }
    if (!address.trim() || address.trim().length < 10) {
      nextErrors.address = "Enter your full delivery address (house no., street, city, state).";
    }
    if (!isValidPinCode(pinCode)) {
      nextErrors.pinCode = "Enter a valid 6-digit pin code.";
    }
    if (!isValidUpiTransactionRef(upiTransactionRef)) {
      nextErrors.upiTransactionRef =
        "Enter the UPI Transaction ID / UTR (6–40 letters or digits) after paying.";
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setError("Please fill in the highlighted fields below.");
      return;
    }

    setFieldErrors({});
    setSubmitting(true);

    try {
      if (!submitIdemKeyRef.current) {
        submitIdemKeyRef.current =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `order-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": submitIdemKeyRef.current,
        },
        body: JSON.stringify({
          productId: product.id,
          quantity,
          customerName,
          customerMobile,
          address,
          pinCode,
          upiTransactionRef,
          organizationUrl,
          formStartedAt: formStartedAtRef.current,
          ...(captchaToken ? { captchaToken } : {}),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        submitIdemKeyRef.current = "";
        setCaptchaReset((prev) => prev + 1);
        throw new Error(data.error || "Unable to place order.");
      }

      submitIdemKeyRef.current = "";
      setConfirmation({
        orderCode: data.order?.orderCode || "ORD",
        productName: data.order?.productName || product.name,
        quantity: Number(data.order?.quantity || quantity),
        unitPriceInr: Number(data.order?.unitPriceInr ?? unitPriceInr ?? 0),
        shippingInr: Number(data.order?.shippingInr ?? shippingInr),
        totalInr: Number(data.order?.totalInr ?? totalInr),
      });
      toast.success("Order placed!", `Order ID: ${data.order?.orderCode || ""}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to place order.";
      setError(msg);
      toast.error("Order failed", msg);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="buy-modal-title"
      closeLabel="Close checkout dialog"
      maxWidthClass="max-w-lg"
    >
      {confirmation ? (
        <div role="status" aria-live="polite" className="py-6 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center">
            <CheckCircle2 className="w-7 h-7 text-emerald-400" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-emerald-300">
              Order Received
            </p>
            <h3 id="buy-modal-title" className="mt-1 font-display text-2xl font-bold text-white">
              {confirmation.orderCode}
            </h3>
          </div>
          <p className="text-xs sm:text-sm text-gray-300 max-w-sm mx-auto">
            Your order for <strong className="text-white">{confirmation.productName}</strong>{" "}
            ({confirmation.quantity}×) is saved. Our admin will verify your UPI payment
            and dispatch your order soon.
          </p>
          <div className="rounded-xl border border-white/10 bg-[#0B0C10] p-3.5 text-left text-xs space-y-1.5 max-w-sm mx-auto">
            <div className="flex justify-between text-gray-300">
              <span>Item Price ({confirmation.quantity}×)</span>
              <span className="tabular-nums">
                {formatInr(confirmation.unitPriceInr * confirmation.quantity)}
              </span>
            </div>
            <div className="flex justify-between text-gray-300">
              <span>Shipping</span>
              <span className="tabular-nums">
                {confirmation.shippingInr > 0
                  ? `+ ${formatInr(confirmation.shippingInr)}`
                  : "Free"}
              </span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-white/10 text-sm font-bold text-white">
              <span>Total Paid</span>
              <span className="tabular-nums">{formatInr(confirmation.totalInr)}</span>
            </div>
          </div>
          <p className="text-[11px] text-gray-400">
            Delivery to: {customerName} · {customerMobile} · Pin {pinCode}
          </p>
          <Button variant="primary" size="md" onClick={onClose}>
            Done
          </Button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="pr-10">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-600/15 border border-violet-500/30 text-[10px] font-semibold uppercase tracking-wider text-violet-300">
              <ShoppingBag className="w-3 h-3" aria-hidden="true" />
              Direct Buy · UPI
            </span>
            <h2 id="buy-modal-title" className="mt-1.5 font-display text-lg sm:text-xl font-bold text-white">
              Buy {product.name}
            </h2>
          </div>

          {/* Product Price + Shipping Summary */}
          <div className="rounded-xl border border-white/10 bg-[#0B0C10] p-3 space-y-2.5">
            <div className="flex items-center gap-3">
              {product.images?.[0] ? (
                <img
                  src={getAutoResizedImageUrl(product.images[0], 160)}
                  alt={product.name}
                  className="w-12 h-12 rounded-lg object-contain bg-[#06070A] border border-white/10 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-lg bg-violet-600/15 border border-violet-500/30 flex items-center justify-center shrink-0">
                  <ShoppingBag className="w-5 h-5 text-violet-300" aria-hidden="true" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-xs sm:text-sm font-semibold text-white truncate">
                  {product.name}
                </p>
                <p className="text-[11px] text-gray-400 tabular-nums">
                  {unitPriceInr !== null ? formatInr(unitPriceInr) : product.price} per unit
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#11131A] p-0.5 shrink-0">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-1.5 rounded text-gray-300 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-3 h-3" aria-hidden="true" />
                </button>
                <span className="w-6 text-center text-xs font-semibold text-white tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= 10}
                  onClick={() => setQuantity((q) => Math.min(10, q + 1))}
                  className="p-1.5 rounded text-gray-300 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            {unitPriceInr !== null && (
              <div className="pt-2 border-t border-white/[0.08] space-y-1 text-xs">
                <div className="flex justify-between text-gray-300">
                  <span>Price ({quantity}×)</span>
                  <span className="tabular-nums">{formatInr(subtotalInr)}</span>
                </div>
                <div className="flex justify-between text-gray-300">
                  <span>Shipping</span>
                  <span className="tabular-nums text-emerald-300">
                    {shippingInr > 0 ? `+ ${formatInr(shippingInr)}` : "Free"}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-white/[0.08] text-sm font-bold text-white">
                  <span>Total Payable</span>
                  <span className="tabular-nums text-violet-200">
                    {formatInr(totalInr)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div role="alert" aria-live="assertive" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-300">
              {error}
            </div>
          )}

          {/* Delivery Details */}
          <div className="space-y-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Delivery Details
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="buy-customer-name" className="block text-xs font-medium text-gray-300 mb-1">
                  Name *
                </label>
                <input
                  id="buy-customer-name"
                  type="text"
                  required
                  aria-invalid={Boolean(fieldErrors.customerName)}
                  value={customerName}
                  onChange={(e) => {
                    setCustomerName(e.target.value);
                    if (fieldErrors.customerName) {
                      setFieldErrors((p) => ({ ...p, customerName: undefined }));
                    }
                  }}
                  placeholder="Your full name"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3 py-2 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.customerName
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.customerName && (
                  <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.customerName}</p>
                )}
              </div>

              <div>
                <label htmlFor="buy-customer-mobile" className="block text-xs font-medium text-gray-300 mb-1">
                  Mobile Number *
                </label>
                <input
                  id="buy-customer-mobile"
                  type="tel"
                  inputMode="tel"
                  required
                  aria-invalid={Boolean(fieldErrors.customerMobile)}
                  value={customerMobile}
                  onChange={(e) => {
                    setCustomerMobile(e.target.value);
                    if (fieldErrors.customerMobile) {
                      setFieldErrors((p) => ({ ...p, customerMobile: undefined }));
                    }
                  }}
                  placeholder="10-digit mobile number"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3 py-2 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.customerMobile
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.customerMobile && (
                  <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.customerMobile}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label htmlFor="buy-customer-address" className="block text-xs font-medium text-gray-300 mb-1">
                  Address *
                </label>
                <textarea
                  id="buy-customer-address"
                  rows={2}
                  required
                  aria-invalid={Boolean(fieldErrors.address)}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    if (fieldErrors.address) {
                      setFieldErrors((p) => ({ ...p, address: undefined }));
                    }
                  }}
                  placeholder="House no., street, landmark, city, state"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3 py-2 text-sm text-white placeholder:text-gray-400 focus:outline-none ${
                    fieldErrors.address
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.address && (
                  <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.address}</p>
                )}
              </div>

              <div>
                <label htmlFor="buy-pin-code" className="block text-xs font-medium text-gray-300 mb-1">
                  Pin Code *
                </label>
                <input
                  id="buy-pin-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  aria-invalid={Boolean(fieldErrors.pinCode)}
                  value={pinCode}
                  onChange={(e) => {
                    setPinCode(e.target.value.replace(/[^\d]/g, "").slice(0, 6));
                    if (fieldErrors.pinCode) {
                      setFieldErrors((p) => ({ ...p, pinCode: undefined }));
                    }
                  }}
                  placeholder="6-digit pin"
                  className={`w-full rounded-xl border bg-[#0B0C10] px-3 py-2 text-sm text-white placeholder:text-gray-400 tabular-nums focus:outline-none ${
                    fieldErrors.pinCode
                      ? "border-rose-500 focus:border-rose-400"
                      : "border-white/10 focus:border-violet-500"
                  }`}
                />
                {fieldErrors.pinCode && (
                  <p className="mt-1 text-[11px] text-rose-300">{fieldErrors.pinCode}</p>
                )}
              </div>
            </div>
          </div>

          {/* UPI Payment Box */}
          <div className="rounded-xl border border-violet-500/30 bg-violet-600/10 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-white flex items-center gap-1.5">
                <IndianRupee className="w-3.5 h-3.5 text-violet-300" aria-hidden="true" />
                Pay via UPI
              </p>
              <span className="text-[10px] font-mono text-violet-200">
                {payment.upiPayeeName}
              </span>
            </div>

            {!payment.upiEnabled ? (
              <p className="text-xs text-amber-200">
                Direct buy checkout is currently paused by the admin. Please check back soon.
              </p>
            ) : !payment.upiId ? (
              <p className="text-xs text-amber-200">
                UPI ID has not been configured yet. Admin can add it in{" "}
                <strong className="text-white">Admin Panel → Payment &amp; Orders</strong>.
              </p>
            ) : (
              <>
                <div className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#0B0C10] px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] text-gray-400">UPI ID</p>
                    <p className="text-xs sm:text-sm font-mono font-semibold text-white truncate">
                      {payment.upiId}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyUpi}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] px-2.5 py-1.5 text-[11px] font-semibold text-white transition cursor-pointer shrink-0"
                  >
                    {copiedUpi ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                </div>

                {payment.upiQrUrl && (
                  <div className="flex justify-center">
                    <div className="rounded-xl bg-white p-2 shadow-lg">
                      <img
                        src={getAutoResizedImageUrl(payment.upiQrUrl, 360)}
                        alt={`UPI QR code for ${payment.upiPayeeName}`}
                        className="w-36 h-36 sm:w-40 sm:h-40 object-contain"
                      />
                    </div>
                  </div>
                )}

                {upiDeepLink && (
                  <a
                    href={upiDeepLink}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white transition"
                  >
                    Pay {formatInr(totalInr)} in UPI App
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}

                {payment.instructions && (
                  <p className="text-[11px] text-gray-300 leading-relaxed">
                    {payment.instructions}
                  </p>
                )}

                <div>
                  <label htmlFor="buy-upi-ref" className="block text-xs font-medium text-gray-200 mb-1">
                    UPI Transaction ID / UTR Number *
                  </label>
                  <input
                    id="buy-upi-ref"
                    type="text"
                    required
                    aria-invalid={Boolean(fieldErrors.upiTransactionRef)}
                    value={upiTransactionRef}
                    onChange={(e) => {
                      setUpiTransactionRef(e.target.value.toUpperCase().slice(0, 40));
                      if (fieldErrors.upiTransactionRef) {
                        setFieldErrors((p) => ({ ...p, upiTransactionRef: undefined }));
                      }
                    }}
                    placeholder="e.g., 432198765432"
                    className={`w-full rounded-xl border bg-[#0B0C10] px-3 py-2 text-sm font-mono text-white placeholder:text-gray-400 focus:outline-none ${
                      fieldErrors.upiTransactionRef
                        ? "border-rose-500 focus:border-rose-400"
                        : "border-white/10 focus:border-violet-500"
                    }`}
                  />
                  {fieldErrors.upiTransactionRef && (
                    <p className="mt-1 text-[11px] text-rose-300">
                      {fieldErrors.upiTransactionRef}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="hidden" aria-hidden="true">
            <label htmlFor="buy-org-url">Organization Website</label>
            <input
              id="buy-org-url"
              name="organizationUrl"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={organizationUrl}
              onChange={(e) => setOrganizationUrl(e.target.value)}
            />
          </div>

          <TurnstileWidget onToken={setCaptchaToken} resetSignal={captchaReset} />

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <span className="inline-flex items-center gap-1 text-[11px] text-gray-400 justify-center sm:justify-start">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              Verified manually by Admin
            </span>
            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <Button variant="secondary" size="md" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                loading={submitting}
                disabled={!canPayWithUpi}
              >
                {submitting
                  ? "Placing Order..."
                  : unitPriceInr !== null
                    ? `Confirm Order · ${formatInr(totalInr)}`
                    : "Confirm Order"}
              </Button>
            </div>
          </div>
        </form>
      )}
    </ModalDialog>
  );
}
