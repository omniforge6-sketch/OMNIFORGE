import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, requireRole } from "@/lib/firebase/admin";
import {
  getBroadcastAudienceSnapshot,
  sendAndLogClientBroadcast,
} from "@/lib/broadcast-service";
import { getRequestBaseUrl } from "@/lib/mailer";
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
    const [summary, broadcastsSnap] = await Promise.all([
      getBroadcastAudienceSnapshot(db),
      db.collection("broadcasts").get(),
    ]);

    const broadcasts = broadcastsSnap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<BroadcastItem, "id">) }))
      .sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""))
      .slice(0, 30);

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

  try {
    const body = await req.json();
    const subject = String(body?.subject || "").trim();
    const headline = String(body?.headline || "").trim();
    const message = String(body?.message || "").trim();
    const serviceId = String(body?.serviceId || "").trim();
    const serviceTitle = String(body?.serviceTitle || "").trim();
    const ctaLabel = String(body?.ctaLabel || "").trim();
    const ctaPath = String(body?.ctaPath || "/#services").trim();

    const audienceRaw = String(body?.audience || "active_clients") as BroadcastAudience;
    const audience: BroadcastAudience = VALID_AUDIENCES.has(audienceRaw)
      ? audienceRaw
      : "active_clients";

    const selectedEmails = Array.isArray(body?.selectedEmails)
      ? body.selectedEmails.map((e: unknown) => String(e || ""))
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
          error:
            "No client email addresses match the selected audience yet.",
          broadcast,
        },
        { status: 400 }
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
