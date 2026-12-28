import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  getBroadcastAudienceSnapshot,
  sendAndLogClientBroadcast,
} from "@/lib/broadcast-service";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
  releaseIdempotencyKey,
} from "@/lib/idempotency";
import { getRequestBaseUrl } from "@/lib/mailer";
import { buildBackpressureResponse, checkRateLimit } from "@/lib/rate-limit";
import {
  BackpressureOverloadError,
  withBackpressureLimit,
} from "@/lib/resilience";
import {
  attachObservabilityHeaders,
  getRequestId,
  safeApiError,
} from "@/lib/server-logger";
import {
  clampString,
  isValidFirestoreId,
  parseBoundedLimit,
  parseJsonObject,
} from "@/lib/validation";
import type { BroadcastAudience, BroadcastItem } from "@/types/domain";

const VALID_AUDIENCES = new Set<BroadcastAudience>([
  "active_clients",
  "clients_and_leads",
  "all_users",
  "selected",
]);

function safeRelativeCtaPath(raw: unknown): string {
  const value = String(raw || "").trim();
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\r\n\t]/.test(value)
  ) {
    return "/#services";
  }
  return value.slice(0, 200);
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
      30,
      100
    );
    const [summary, broadcastsSnap] = await Promise.all([
      getBroadcastAudienceSnapshot(db),
      db
        .collection("broadcasts")
        .orderBy("createdAt", "desc")
        .limit(maxDocs)
        .get(),
    ]);

    const broadcasts = broadcastsSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<BroadcastItem, "id">),
    }));

    return attachObservabilityHeaders(
      NextResponse.json({ summary, broadcasts }),
      startedAt,
      reqId
    );
  } catch (err) {
    return safeApiError(err, "Failed to load notification center.", {
      route: "/api/admin/notify:GET",
      req,
      actorUid: authResult.user.uid,
      requestId: reqId,
    });
  }
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  const reqId = getRequestId(req);
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return attachObservabilityHeaders(
      NextResponse.json({ error: "Database unavailable." }, { status: 503 }),
      startedAt,
      reqId
    );
  }

  const rl = await checkRateLimit({
    bucket: "admin-broadcast",
    identifier: user.uid,
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!rl.allowed) return attachObservabilityHeaders(rl.response, startedAt, reqId);

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  const claim = await claimIdempotencyKey({
    scope: `admin:notify:${user.uid}`,
    key: readIdempotencyKey(req),
  });
  if (!claim.proceed) {
    return attachObservabilityHeaders(claim.replayResponse, startedAt, reqId);
  }
  const idemDocId = claim.docId;

  try {
    const subject = clampString(body.subject, 200);
    const headline = clampString(body.headline, 200);
    const message = clampString(body.message, 8000);
    const serviceId = String(body.serviceId || "").trim();
    if (serviceId && !isValidFirestoreId(serviceId)) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json({ error: "Invalid serviceId." }, { status: 400 }),
        startedAt,
        reqId
      );
    }
    const serviceTitle = clampString(body.serviceTitle, 140);
    const ctaLabel = clampString(body.ctaLabel, 80);
    const ctaPath = safeRelativeCtaPath(body.ctaPath);

    const audienceRaw = String(body.audience || "active_clients").trim();
    if (!VALID_AUDIENCES.has(audienceRaw as BroadcastAudience)) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Invalid broadcast audience specified." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }
    const audience = audienceRaw as BroadcastAudience;

    const selectedEmails = Array.isArray(body.selectedEmails)
      ? body.selectedEmails.slice(0, 500).map((e: unknown) => String(e || ""))
      : [];

    if (!subject || !message) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          { error: "Subject and message body are required." },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    const { broadcast, mailResult } = await withBackpressureLimit(
      "admin-broadcast",
      3,
      () =>
        sendAndLogClientBroadcast(db, {
          subject,
          headline: headline || subject,
          message,
          audience,
          selectedEmails,
          serviceId,
          serviceTitle,
          ctaLabel: ctaLabel || undefined,
          ctaPath,
          sentBy: user.email,
          appBaseUrl: getRequestBaseUrl(req),
        })
    );

    if (mailResult.recipients.length === 0) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          {
            error: "No client email addresses match the selected audience yet.",
          },
          { status: 400 }
        ),
        startedAt,
        reqId
      );
    }

    if (!mailResult.sent && mailResult.sentCount === 0) {
      await releaseIdempotencyKey(idemDocId);
      return attachObservabilityHeaders(
        NextResponse.json(
          {
            ok: false,
            error: "Email delivery failed. Check server SMTP configuration.",
            broadcast,
            mailResult: {
              sent: false,
              sentCount: mailResult.sentCount,
              failedCount: mailResult.failedCount,
            },
          },
          { status: 502 }
        ),
        startedAt,
        reqId
      );
    }

    const responseBody = {
      ok: mailResult.sent,
      broadcast,
      mailResult,
    };
    await completeIdempotencyKey(idemDocId, 200, responseBody);
    return attachObservabilityHeaders(
      NextResponse.json(responseBody),
      startedAt,
      reqId
    );
  } catch (err) {
    await releaseIdempotencyKey(idemDocId);
    if (err instanceof BackpressureOverloadError) {
      return attachObservabilityHeaders(
        buildBackpressureResponse(err),
        startedAt,
        reqId
      );
    }
    return safeApiError(err, "Failed to send broadcast email.", {
      route: "/api/admin/notify:POST",
      req,
      actorUid: user.uid,
      requestId: reqId,
    });
  }
}
