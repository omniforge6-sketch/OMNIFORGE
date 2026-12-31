import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildUpiPaymentUri,
  DEFAULT_PAYMENT_SETTINGS,
  formatInr,
  isValidIndianMobile,
  isValidPinCode,
  isValidUpiId,
  isValidUpiTransactionRef,
  parseInrPrice,
  sanitizePaymentSettings,
} from "../src/lib/payment.ts";

describe("Direct buy INR pricing & UPI payment helpers", () => {
  it("parses INR price strings into numeric amounts safely", () => {
    assert.equal(parseInrPrice("₹1,499"), 1499);
    assert.equal(parseInrPrice("₹50"), 50);
    assert.equal(parseInrPrice("₹300 / unit"), 300);
    assert.equal(parseInrPrice("1499"), 1499);
    assert.equal(parseInrPrice("Contact us"), null);
    assert.equal(parseInrPrice("0"), null);
    assert.equal(parseInrPrice("-500"), null);
    assert.equal(parseInrPrice(""), null);
  });

  it("formats INR values using Indian numbering", () => {
    assert.equal(formatInr(50), "₹50");
    assert.equal(formatInr(1599), "₹1,599");
    assert.equal(formatInr(150000), "₹1,50,000");
  });

  it("validates UPI VPAs and builds safe upi://pay deep links", () => {
    assert.equal(isValidUpiId("omniforge@ybl"), true);
    assert.equal(isValidUpiId("user.name-1@okaxis"), true);
    assert.equal(isValidUpiId("bad upi@ybl"), false);
    assert.equal(isValidUpiId("not-a-upi"), false);
    assert.equal(isValidUpiId(""), false);

    const uri = buildUpiPaymentUri({
      upiId: "omniforge@ybl",
      payeeName: "OMNIFORGE",
      amountInr: 1599,
      note: "Network jammer x1",
    });
    assert.ok(uri.startsWith("upi://pay?"));
    assert.ok(uri.includes("pa=omniforge%40ybl"));
    assert.ok(uri.includes("am=1599.00"));
    assert.ok(uri.includes("cu=INR"));
    assert.equal(
      buildUpiPaymentUri({
        upiId: "invalid",
        payeeName: "OMNIFORGE",
        amountInr: 1599,
      }),
      ""
    );
  });

  it("defaults shipping charge to ₹100 and sanitizes settings", () => {
    assert.equal(DEFAULT_PAYMENT_SETTINGS.shippingChargeInr, 100);
    const cleaned = sanitizePaymentSettings({
      upiId: "omniforge@okicici",
      shippingChargeInr: undefined,
      upiQrUrl: "javascript:alert(1)",
    });
    assert.equal(cleaned.shippingChargeInr, 100);
    assert.equal(cleaned.upiId, "omniforge@okicici");
    assert.equal(cleaned.upiQrUrl, "");

    const freeShip = sanitizePaymentSettings({ shippingChargeInr: 0 });
    assert.equal(freeShip.shippingChargeInr, 0);
  });

  it("validates Indian mobile numbers, pin codes, and UTR references", () => {
    assert.equal(isValidIndianMobile("9876543210"), true);
    assert.equal(isValidIndianMobile("+91 98765 43210"), true);
    assert.equal(isValidIndianMobile("1234567890"), false);
    assert.equal(isValidIndianMobile("98765"), false);

    assert.equal(isValidPinCode("110001"), true);
    assert.equal(isValidPinCode("560034"), true);
    assert.equal(isValidPinCode("012345"), false);
    assert.equal(isValidPinCode("12345"), false);

    assert.equal(isValidUpiTransactionRef("432198765432"), true);
    assert.equal(isValidUpiTransactionRef("UTR-99A88B"), true);
    assert.equal(isValidUpiTransactionRef("123"), false);
    assert.equal(isValidUpiTransactionRef("bad ref!"), false);
  });
});
