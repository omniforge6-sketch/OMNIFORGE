import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import {
  getAdminDb,
  isFirebaseAdminConfigured,
  requireRole,
} from "@/lib/firebase/admin";
import { isApprovedPublishedItem } from "@/lib/admin-notifications";
import { verifyPublicFormBotProtection } from "@/lib/bot-protection";
import { getSiteSettingsOrThrow } from "@/lib/firestore-data";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import {
  DEFAULT_PAYMENT_SETTINGS,
  isValidIndianMobile,
  isValidPinCode,
  isValidUpiId,
  isValidUpiTransactionRef,
  normalizeIndianMobile,
  normalizePinCode,
  parseInrPrice,
  sanitizePaymentSettings,
} from "@/lib/payment";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { ProductItem, ProductOrderItem } from "@/types/domain";

function generateOrderCode(): string {
  const year = new Date().getFullYear();
  const num = randomInt(1000, 9999);
  return `OF-${year}-${num}`;
}

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  try {
    const maxDocs = parseBoundedLimit(
      req.nextUrl.searchParams.get("limit"),
      50,
      100
    );
    const snap = await db
      .collection("orders")
      .orderBy("createdAt", "desc")
      .limit(maxDocs)
      .get();

    const orders = snap.docs.map((doc) => ({
      ...(doc.data() as ProductOrderItem),
      id: doc.id,
    }));

    return attachObservabilityHeaders(
      NextResponse.json({ orders }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load orders.", {
      route: "/api/orders:GET",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Orders service is temporarily unavailable." },
        { status: 503 }
      ),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const clientIp = getClientIp(req);
  const ipRate = await checkRateLimit({
    bucket: "orders_submit_ip",
    identifier: clientIp,
    limit: 12,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipRate.allowed) {
    return attachObservabilityHeaders(ipRate.response, startedAt, reqId);
  }

  const parsed = await parseJsonObject(req, 16 * 1024);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const botCheck = await verifyPublicFormBotProtection(req, body, {
    formName: "product_order",
    requestId: reqId,
  });
  if (!botCheck.allowed) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: botCheck.reason || "Anti-spam verification failed." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  const idemKey = readIdempotencyKey(req);
  const idempotencyClaim = await claimIdempotencyKey({
    scope: "orders_submit",
    key: idemKey,
  });
  if (!idempotencyClaim.proceed) {
    return attachObservabilityHeaders(
      idempotencyClaim.replayResponse,
      startedAt,
      reqId
    );
  }

  const releaseOnError = async (status: number, error: string) => {
    await releaseIdempotencyKey(idempotencyClaim.docId);
    return attachObservabilityHeaders(
      NextResponse.json({ error }, { status }),
      startedAt,
      reqId
    );
  };

  try {
    const productId = String(body.productId || "").trim();
    if (!isValidFirestoreId(productId)) {
      return releaseOnError(400, "Invalid product selection.");
    }

    const rawQty = Number(body.quantity ?? 1);
    const quantity = Number.isFinite(rawQty)
      ? Math.min(Math.max(Math.trunc(rawQty), 1), 10)
      : 1;

    const customerName = clampString(body.customerName, 100);
    const customerMobile = normalizeIndianMobile(String(body.customerMobile || ""));
    const address = clampString(body.address, 600);
    const pinCode = normalizePinCode(String(body.pinCode || ""));
    const upiTransactionRef = String(body.upiTransactionRef || "")
      .trim()
      .toUpperCase()
      .slice(0, 40);

    if (customerName.length < 2) {
      return releaseOnError(400, "Enter your full name (at least 2 characters).");
    }
    if (!isValidIndianMobile(customerMobile)) {
      return releaseOnError(400, "Enter a valid 10-digit mobile number.");
    }
    if (address.length < 10) {
      return releaseOnError(400, "Enter your full delivery address (at least 10 characters).");
    }
    if (!isValidPinCode(pinCode)) {
      return releaseOnError(400, "Enter a valid 6-digit pin code.");
    }

    const mobileRate = await checkRateLimit({
      bucket: "orders_submit_mobile",
      identifier: customerMobile,
      limit: 8,
      windowMs: 60 * 60 * 1000,
    });
    if (!mobileRate.allowed) {
      await releaseIdempotencyKey(idempotencyClaim.docId);
      return attachObservabilityHeaders(mobileRate.response, startedAt, reqId);
    }

    // Authoritative server-side lookup for product & payment settings (never trust client prices)
    const [productSnap, settings] = await Promise.all([
      db.collection("products").doc(productId).get(),
      getSiteSettingsOrThrow().catch(() => null),
    ]);

    if (!productSnap.exists) {
      return releaseOnError(404, "Selected product is no longer available.");
    }
    const product = {
      ...(productSnap.data() as ProductItem),
      id: productSnap.id,
    };
    if (!isApprovedPublishedItem(product)) {
      return releaseOnError(404, "Selected product is not available for purchase.");
    }

    const unitPriceInr = parseInrPrice(product.price);
    if (unitPriceInr === null) {
      return releaseOnError(
        400,
        "This product does not have a valid INR price yet. Please contact support."
      );
    }

    const payment = sanitizePaymentSettings(
      settings?.payment || DEFAULT_PAYMENT_SETTINGS
    );
    if (!payment.upiEnabled) {
      return releaseOnError(
        503,
        "Direct buy checkout is temporarily paused. Please try again later."
      );
    }
    if (!payment.upiId || !isValidUpiId(payment.upiId)) {
      return releaseOnError(
        503,
        "Admin has not configured a UPI ID yet. Please check back soon."
      );
    }
    if (!isValidUpiTransactionRef(upiTransactionRef)) {
      return releaseOnError(
        400,
        "Enter your UPI Transaction ID / UTR number (6–40 letters or digits) after completing payment."
      );
    }

    const shippingInr = payment.shippingChargeInr;
    const totalInr = unitPriceInr * quantity + shippingInr;
    const now = new Date().toISOString();
    const orderRef = db.collection("orders").doc();
    const orderCode = generateOrderCode();

    const order: ProductOrderItem = {
      id: orderRef.id,
      orderCode,
      productId: product.id,
      productName: product.name,
      ...(product.sku ? { productSku: product.sku } : {}),
      ...(product.images?.[0] ? { productImageUrl: product.images[0] } : {}),
      quantity,
      unitPriceInr,
      shippingInr,
      totalInr,
      currency: "INR",
      customerName,
      customerMobile,
      address,
      pinCode,
      upiIdUsed: payment.upiId,
      upiTransactionRef,
      status: "pending_verification",
      createdAt: now,
      updatedAt: now,
    };

    const notifRef = db.collection("admin_notifications").doc();
    const batch = db.batch();
    batch.set(orderRef, order);
    batch.set(notifRef, {
      id: notifRef.id,
      type: "product_order",
      itemType: "order",
      itemId: order.id,
      itemTitle: `${product.name} (${orderCode})`,
      category: `₹${totalInr.toLocaleString("en-IN")} UPI`,
      summary: `${customerName} · ${customerMobile} · Pin ${pinCode} · UTR: ${upiTransactionRef}`,
      submittedByEmail: "",
      submittedByName: customerName,
      status: "unread",
      createdAt: now,
      updatedAt: now,
    });
    await batch.commit();

    const payload = {
      ok: true,
      order: {
        id: order.id,
        orderCode: order.orderCode,
        productName: order.productName,
        quantity: order.quantity,
        unitPriceInr: order.unitPriceInr,
        shippingInr: order.shippingInr,
        totalInr: order.totalInr,
        status: order.status,
        createdAt: order.createdAt,
      },
    };

    await completeIdempotencyKey(idempotencyClaim.docId, 201, payload);
    logServerEvent("INFO", "order.created", {
      requestId: reqId,
      orderId: order.id,
      orderCode: order.orderCode,
      totalInr,
      quantity,
    });

    return attachObservabilityHeaders(
      NextResponse.json(payload, { status: 201 }),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idempotencyClaim.docId);
    return safeApiError(err, "Unable to place your order right now.", {
      route: "/api/orders:POST",
      req,
      requestId: reqId,
    });
  }
}
