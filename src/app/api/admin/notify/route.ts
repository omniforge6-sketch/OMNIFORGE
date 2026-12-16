import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  getBroadcastAudienceSnapshot,
  sendAndLogClientBroadcast,
} from "@/lib/broadcast-service";
import { getRequestBaseUrl } from "@/lib/mailer";
import { parseBoundedLimit, parseJsonObject } from "@/lib/validation";
import type { BroadcastAudience, BroadcastItem } from "@/types/domain";

const VALID_AUDIENCES = new Set<BroadcastAudience>([
  "active_clients",
  "clients_and_leads",
  "all_users",
  "selected",
]);

export async function GET(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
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

    return NextResponse.json({ summary, broadcasts });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load notification center.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const authResult = await requireRole(req, ["admin"]);
  if (authResult.errorResponse) return authResult.errorResponse;

  const { user } = authResult;
  const db = getAdminDb();
  if (!db) {
    return NextResponse.json({ error: "Database unavailable." }, { status: 503 });
  }

  const parsed = await parseJsonObject(req);
  if (parsed.errorResponse) return parsed.errorResponse;
  const body = parsed.data;

  try {
    const subject = String(body.subject || "").trim().slice(0, 200);
    const headline = String(body.headline || "").trim().slice(0, 200);
    const message = String(body.message || "").trim().slice(0, 8000);
    const serviceId = String(body.serviceId || "").trim();
    const serviceTitle = String(body.serviceTitle || "").trim().slice(0, 140);
    const ctaLabel = String(body.ctaLabel || "").trim().slice(0, 80);
    const rawCtaPath = String(body.ctaPath || "/#services").trim();
    const ctaPath =
      rawCtaPath.startsWith("/") && !rawCtaPath.startsWith("//")
        ? rawCtaPath
        : "/#services";

    const audienceRaw = String(body.audience || "active_clients").trim();
    if (!VALID_AUDIENCES.has(audienceRaw as BroadcastAudience)) {
      return NextResponse.json(
        { error: "Invalid broadcast audience specified." },
        { status: 400 }
      );
    }
    const audience = audienceRaw as BroadcastAudience;

    const selectedEmails = Array.isArray(body.selectedEmails)
      ? body.selectedEmails.slice(0, 500).map((e: unknown) => String(e || ""))
      : [];

    if (!subject || !message) {
      return NextResponse.json(
        { error: "Subject and message body are required." },
        { status: 400 }
      );
    }

    const { broadcast, mailResult } = await sendAndLogClientBroadcast(db, {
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
    });

    if (mailResult.recipients.length === 0) {
      return NextResponse.json(
        {
          error: "No client email addresses match the selected audience yet.",
        },
        { status: 400 }
      );
    }

    if (!mailResult.sent && mailResult.sentCount === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: mailResult.error || "Email delivery failed.",
          broadcast,
          mailResult,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: mailResult.sent,
      broadcast,
      mailResult,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send broadcast email.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
