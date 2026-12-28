import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import {
  getEmailPreferenceDocId,
  maskEmailAddress,
  setMarketingOptOut,
  verifyUnsubscribeToken,
} from "@/lib/marketing-optout";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  attachObservabilityHeaders,
  getRequestId,
  logServerEvent,
  safeApiError,
} from "@/lib/server-logger";
import { parseJsonObject } from "@/lib/validation";

export async function GET(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const token = (req.nextUrl.searchParams.get("token") || "").trim();
  const email = verifyUnsubscribeToken(token);
  if (!email) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { valid: false, error: "Invalid or malformed unsubscribe link." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  const db = getAdminDb();
  let optedOut = false;
  if (db) {
    const snap = await db
      .collection("email_preferences")
      .doc(getEmailPreferenceDocId(email))
      .get()
      .catch(() => null);
    optedOut = Boolean(snap?.exists && snap.data()?.marketingOptOut === true);
  }

  return attachObservabilityHeaders(
    NextResponse.json({
      valid: true,
      maskedEmail: maskEmailAddress(email),
      optedOut,
    }),
    startedAt,
    reqId
  );
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);

  const rl = await checkRateLimit({
    bucket: "public-unsubscribe",
    identifier: getClientIp(req),
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  if (!isFirebaseAdminConfigured()) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Service unavailable." }, { status: 503 }),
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

  let token = (req.nextUrl.searchParams.get("token") || "").trim();
  let optedOut = true;

  const contentType = (req.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const parsed = await parseJsonObject(req, 8 * 1024);
    if (parsed.errorResponse) return parsed.errorResponse;
    if (typeof parsed.data.token === "string") {
      token = parsed.data.token.trim();
    }
    if (typeof parsed.data.optedOut === "boolean") {
      optedOut = parsed.data.optedOut;
    }
  }

  const email = verifyUnsubscribeToken(token);
  if (!email) {
    return attachObservabilityHeaders(
      NextResponse.json(
        { error: "Invalid or malformed unsubscribe link." },
        { status: 400 }
      ),
      startedAt,
      reqId
    );
  }

  try {
    await setMarketingOptOut(db, email, optedOut);
    logServerEvent("INFO", "marketing_email_preference_updated", {
      requestId: reqId,
      optedOut,
    });

    return attachObservabilityHeaders(
      NextResponse.json({
        ok: true,
        optedOut,
        maskedEmail: maskEmailAddress(email),
      }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to update email preference.", {
      route: "/api/public/unsubscribe:POST",
      req,
      requestId: reqId,
    });
  }
}
