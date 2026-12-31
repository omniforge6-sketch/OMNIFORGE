import { sanitizeHttpUrl } from "./validation-core.ts";
import type { PaymentSettings } from "../types/domain.ts";

export const DEFAULT_SHIPPING_CHARGE_INR = 100;

export const DEFAULT_PAYMENT_SETTINGS: PaymentSettings = {
  upiEnabled: true,
  upiId: "",
  upiPayeeName: "OMNIFORGE",
  shippingChargeInr: DEFAULT_SHIPPING_CHARGE_INR,
  upiQrUrl: "",
  upiQrPublicId: "",
  instructions:
    "Pay via any UPI app (Google Pay, PhonePe, Paytm, BHIM) and enter your UTR / Transaction ID to confirm your order.",
};

export function isValidUpiId(raw: string | null | undefined): boolean {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return false;
  if (trimmed.length > 100 || /\s/.test(trimmed)) return false;
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9.-]{1,32}$/.test(trimmed);
}

export function sanitizePaymentSettings(
  raw: Partial<PaymentSettings> | null | undefined
): PaymentSettings {
  const rawShipping = Number(raw?.shippingChargeInr);
  const shippingChargeInr =
    raw?.shippingChargeInr !== undefined &&
    raw?.shippingChargeInr !== null &&
    Number.isFinite(rawShipping) &&
    rawShipping >= 0
      ? Math.min(Math.round(rawShipping), 100_000)
      : DEFAULT_SHIPPING_CHARGE_INR;

  const rawUpiId = String(raw?.upiId || "").trim().slice(0, 100);
  const upiId = rawUpiId && isValidUpiId(rawUpiId) ? rawUpiId : "";

  const upiPayeeName =
    String(raw?.upiPayeeName || DEFAULT_PAYMENT_SETTINGS.upiPayeeName)
      .replace(/[\r\n\t]+/g, " ")
      .trim()
      .slice(0, 80) || "OMNIFORGE";

  const upiQrUrl = sanitizeHttpUrl(String(raw?.upiQrUrl || ""), {
    allowRelative: false,
  });
  const upiQrPublicId =
    upiQrUrl && typeof raw?.upiQrPublicId === "string"
      ? raw.upiQrPublicId.trim().slice(0, 200)
      : "";

  const instructions =
    typeof raw?.instructions === "string"
      ? raw.instructions.trim().slice(0, 400)
      : DEFAULT_PAYMENT_SETTINGS.instructions;

  return {
    upiEnabled: raw?.upiEnabled !== false,
    upiId,
    upiPayeeName,
    shippingChargeInr,
    upiQrUrl,
    ...(upiQrPublicId ? { upiQrPublicId } : {}),
    instructions,
  };
}

/**
 * Parses an INR display price string (e.g. "₹1,499", "₹50", "1499") into a numeric INR amount.
 * Returns null when no valid positive amount can be parsed.
 */
export function parseInrPrice(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0 || raw > 10_000_000) return null;
    return Math.round(raw);
  }
  const text = String(raw || "").trim();
  if (!text) return null;
  if (/^-|₹\s*-/.test(text)) return null;

  // Extract first numeric price token (handles "₹1,499", "₹ 50", "₹1,499 / unit", "1499 INR")
  const match = text.replace(/,/g, "").match(/(-?\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const amount = Number(match[1]);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return null;
  return Math.round(amount);
}

export function formatInr(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  return `₹${new Intl.NumberFormat("en-IN").format(safe)}`;
}

export function buildUpiPaymentUri(params: {
  upiId: string;
  payeeName: string;
  amountInr: number;
  note?: string;
}): string {
  const upiId = params.upiId.trim();
  if (!isValidUpiId(upiId)) return "";
  const amount = Number(params.amountInr);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return "";

  const payeeName =
    params.payeeName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 60) || "OMNIFORGE";
  const note = String(params.note || "OMNIFORGE Order")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, 80);

  const qs = new URLSearchParams({
    pa: upiId,
    pn: payeeName,
    am: amount.toFixed(2),
    cu: "INR",
    tn: note,
  });
  return `upi://pay?${qs.toString()}`;
}

export function normalizeIndianMobile(raw: string | null | undefined): string {
  let digits = String(raw || "").replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits;
}

export function isValidIndianMobile(raw: string | null | undefined): boolean {
  const digits = normalizeIndianMobile(raw);
  return /^[6-9]\d{9}$/.test(digits);
}

export function normalizePinCode(raw: string | null | undefined): string {
  return String(raw || "").replace(/[^\d]/g, "");
}

export function isValidPinCode(raw: string | null | undefined): boolean {
  return /^[1-9]\d{5}$/.test(normalizePinCode(raw));
}

export function isValidUpiTransactionRef(raw: string | null | undefined): boolean {
  const clean = String(raw || "").trim();
  return /^[a-zA-Z0-9-]{6,40}$/.test(clean);
}
