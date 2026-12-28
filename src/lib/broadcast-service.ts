import type { NextRequest } from "next/server";
import { FieldPath, type Firestore } from "firebase-admin/firestore";
import { normalizeEmail } from "@/lib/firebase/admin";
import { getSiteSettings } from "@/lib/firestore-data";
import { getRequestBaseUrl, sendClientAnnouncementEmail } from "@/lib/mailer";
import { filterOutOptedOutEmails } from "@/lib/marketing-optout";
import { logServerEvent } from "@/lib/server-logger";
import { clampString, isValidEmailAddress } from "@/lib/validation";
import type {
  AppUser,
  BroadcastAudience,
  BroadcastItem,
  LeadItem,
  ServiceItem,
} from "@/types/domain";

export interface AudienceSummary {
  activeClientCount: number;
  leadEmailCount: number;
  clientsAndLeadsCount: number;
  totalRegisteredCount: number;
  activeClientEmails: string[];
  leadEmails: string[];
  allRegisteredEmails: string[];
}

function collectValidEmails(raw: Array<string | undefined>): string[] {
  return Array.from(
    new Set(
      raw
        .map((e) => normalizeEmail(e || ""))
        .filter((e) => isValidEmailAddress(e))
    )
  );
}

async function fetchPagedCollection<T>(
  db: Firestore,
  collectionName: string,
  fields: string[],
  maxTotal = 2000
): Promise<T[]> {
  const pageSize = 500;
  const rows: T[] = [];
  let lastDoc: FirebaseFirestore.QueryDocumentSnapshot | null = null;

  while (rows.length < maxTotal) {
    let q = db
      .collection(collectionName)
      .orderBy(FieldPath.documentId())
      .select(...fields)
      .limit(Math.min(pageSize, maxTotal - rows.length));
    if (lastDoc) {
      q = q.startAfter(lastDoc);
    }
    const snap = await q.get();
    if (snap.empty) break;
    for (const d of snap.docs) {
      rows.push(d.data() as T);
    }
    if (snap.docs.length < pageSize) break;
    lastDoc = snap.docs[snap.docs.length - 1];
  }

  return rows;
}

export async function getBroadcastAudienceSnapshot(
  db: Firestore
): Promise<AudienceSummary> {
  const [users, leads] = await Promise.all([
    fetchPagedCollection<Partial<AppUser>>(db, "users", ["email", "role"]),
    fetchPagedCollection<Partial<LeadItem>>(db, "leads", ["clientEmail"]),
  ]);

  const activeClientEmails = collectValidEmails(
    users.filter((u) => !u.role || u.role === "client").map((u) => u.email)
  );
  const allRegisteredEmails = collectValidEmails(users.map((u) => u.email));
  const leadEmails = collectValidEmails(leads.map((l) => l.clientEmail));
  const combinedClientsAndLeads = collectValidEmails([
    ...activeClientEmails,
    ...leadEmails,
  ]);

  return {
    activeClientCount: activeClientEmails.length,
    leadEmailCount: leadEmails.length,
    clientsAndLeadsCount: combinedClientsAndLeads.length,
    totalRegisteredCount: allRegisteredEmails.length,
    activeClientEmails,
    leadEmails,
    allRegisteredEmails,
  };
}

export async function sendAndLogClientBroadcast(
  db: Firestore,
  params: {
    subject: string;
    headline?: string;
    message: string;
    audience: BroadcastAudience;
    selectedEmails?: string[];
    serviceId?: string;
    serviceTitle?: string;
    badgeText?: string;
    ctaLabel?: string;
    ctaPath?: string;
    sentBy: string;
    appBaseUrl?: string;
  }
): Promise<{
  broadcast: BroadcastItem | null;
  mailResult: Awaited<ReturnType<typeof sendClientAnnouncementEmail>>;
}> {
  const [snapshot, settings] = await Promise.all([
    getBroadcastAudienceSnapshot(db),
    getSiteSettings(),
  ]);

  let targetRecipients: string[] = [];
  if (params.audience === "selected") {
    targetRecipients = collectValidEmails(params.selectedEmails || []);
  } else if (params.audience === "all_users") {
    targetRecipients = snapshot.allRegisteredEmails;
  } else if (params.audience === "clients_and_leads") {
    targetRecipients = collectValidEmails([
      ...snapshot.activeClientEmails,
      ...snapshot.leadEmails,
    ]);
  } else {
    targetRecipients = snapshot.activeClientEmails;
  }

  targetRecipients = await filterOutOptedOutEmails(db, targetRecipients);

  const brandName = settings.brandName || "OMNIFORGE";
  const subject = params.subject.trim();
  const headline = (params.headline || subject).trim();
  const message = params.message.trim();

  if (targetRecipients.length === 0) {
    return {
      broadcast: null,
      mailResult: {
        sent: false,
        sentCount: 0,
        failedCount: 0,
        recipients: [],
        error: "No valid recipient email addresses matched the selected audience.",
      },
    };
  }

  const mailResult = await sendClientAnnouncementEmail(
    {
      recipients: targetRecipients,
      subject,
      headline,
      message,
      badgeText: params.badgeText,
      serviceTitle: params.serviceTitle,
      ctaLabel: params.ctaLabel,
      ctaPath: params.ctaPath,
    },
    brandName,
    params.appBaseUrl
  );

  const now = new Date().toISOString();
  const ref = db.collection("broadcasts").doc();
  const status: BroadcastItem["status"] =
    mailResult.sentCount > 0 && mailResult.failedCount === 0
      ? "sent"
      : mailResult.sentCount > 0
        ? "partial"
        : "failed";

  const broadcast: BroadcastItem = {
    id: ref.id,
    subject,
    headline,
    message,
    audience: params.audience,
    serviceId: params.serviceId || "",
    serviceTitle: params.serviceTitle || "",
    recipientCount: mailResult.recipients.length,
    sentCount: mailResult.sentCount,
    failedCount: mailResult.failedCount,
    recipientsPreview: mailResult.recipients.slice(0, 12),
    sentBy: params.sentBy,
    status,
    error: clampString(mailResult.error, 400),
    createdAt: now,
  };

  if (mailResult.error) {
    logServerEvent("WARN", "client_broadcast_mail_warning", {
      broadcastId: ref.id,
      sentBy: params.sentBy,
      failedCount: mailResult.failedCount,
      error: mailResult.error,
    });
  }

  await ref.set(broadcast);

  return { broadcast, mailResult };
}

export interface LaunchNotificationResult {
  attempted: boolean;
  sent: boolean;
  sentCount: number;
  recipientCount: number;
  error?: string;
}

export async function triggerOptionalServiceLaunchNotification(
  db: Firestore,
  req: NextRequest,
  body: Record<string, unknown>,
  service: ServiceItem,
  sentBy: string
): Promise<LaunchNotificationResult | null> {
  if (body?.notifyClients !== true || service.published === false) {
    return null;
  }

  try {
    const audienceRaw = String(body?.notifyAudience || "active_clients");
    const audience: BroadcastAudience =
      audienceRaw === "clients_and_leads" || audienceRaw === "all_users"
        ? audienceRaw
        : "active_clients";

    const { mailResult } = await notifyOnServiceLaunch(db, service, {
      audience,
      customSubject:
        typeof body?.notifySubject === "string" ? body.notifySubject : undefined,
      customMessage:
        typeof body?.notifyMessage === "string" ? body.notifyMessage : undefined,
      sentBy,
      appBaseUrl: getRequestBaseUrl(req),
    });

    return {
      attempted: true,
      sent: mailResult.sent,
      sentCount: mailResult.sentCount,
      recipientCount: mailResult.recipients.length,
      error: mailResult.error,
    };
  } catch (err) {
    return {
      attempted: true,
      sent: false,
      sentCount: 0,
      recipientCount: 0,
      error:
        err instanceof Error ? err.message : "Failed to send launch notification.",
    };
  }
}

export async function notifyOnServiceLaunch(
  db: Firestore,
  service: ServiceItem,
  options: {
    audience?: BroadcastAudience;
    customSubject?: string;
    customMessage?: string;
    sentBy: string;
    appBaseUrl?: string;
  }
) {
  const deliverablesLine =
    service.deliverables?.length > 0
      ? `\n\nKey Deliverables:\n• ${service.deliverables.join("\n• ")}`
      : "";

  const defaultMessage = `We have just launched a new service track: ${service.title} (${service.category}).\n\n${service.tagline}\n\n${service.description || ""}${deliverablesLine}\n\nStarting at ${service.startingPrice || "Custom Quote"} · Typical turnaround: ${service.turnaround || "Flexible"}.`;

  return sendAndLogClientBroadcast(db, {
    subject:
      options.customSubject?.trim() ||
      `New Service Launched: ${service.title}`,
    headline: `Introducing ${service.title}`,
    message: options.customMessage?.trim() || defaultMessage.trim(),
    audience: options.audience || "active_clients",
    serviceId: service.id,
    serviceTitle: service.title,
    badgeText: `New Service Launch · ${service.category}`,
    ctaLabel: `Explore ${service.title} →`,
    ctaPath: "/#service-tabs",
    sentBy: options.sentBy,
    appBaseUrl: options.appBaseUrl,
  });
}
