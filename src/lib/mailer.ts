import nodemailer from "nodemailer";
import type { LeadItem, UserRole } from "@/types/domain";

function getGmailCredentials() {
  const user = (process.env.GMAIL_USER || "").trim();
  const pass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "").trim();
  return { user, pass };
}

export function isMailerConfigured(): boolean {
  const { user, pass } = getGmailCredentials();
  return Boolean(
    user &&
      pass &&
      user !== "yourstudio@gmail.com" &&
      !pass.includes("xxxx")
  );
}

export function createGmailTransporter() {
  const { user, pass } = getGmailCredentials();
  return nodemailer.createTransport({
    service: "gmail",
    auth: { user, pass },
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function normalizeOrigin(raw?: string | null): string | undefined {
  const trimmed = (raw || "").trim();
  if (!trimmed) return undefined;
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : trimmed.startsWith("localhost") || trimmed.startsWith("127.0.0.1")
    ? `http://${trimmed}`
    : `https://${trimmed}`;

  try {
    const url = new URL(withProtocol);
    if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
    if (url.username || url.password) return undefined;
    if (!url.hostname || url.hostname === "0.0.0.0") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function getRequestBaseUrl(req?: {
  headers?: { get(name: string): string | null };
  nextUrl?: { origin?: string };
}): string | undefined {
  if (!req) return undefined;
  const headers = req.headers;

  const forwardedHost = headers?.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = headers?.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) {
    const proto =
      forwardedProto ||
      (forwardedHost.startsWith("localhost") || forwardedHost.startsWith("127.0.0.1")
        ? "http"
        : "https");
    const origin = normalizeOrigin(`${proto}://${forwardedHost}`);
    if (origin) return origin;
  }

  const host = headers?.get("host")?.split(",")[0]?.trim();
  if (host) {
    const proto =
      forwardedProto ||
      (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    const origin = normalizeOrigin(`${proto}://${host}`);
    if (origin) return origin;
  }

  const headerOrigin = normalizeOrigin(headers?.get("origin"));
  if (headerOrigin) return headerOrigin;

  return normalizeOrigin(req.nextUrl?.origin);
}

export function resolvePublicAppUrl(requestOrigin?: string): string {
  const fromRequest = normalizeOrigin(requestOrigin);
  if (fromRequest) return fromRequest;

  const fromVercelProd = normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  if (fromVercelProd) return fromVercelProd;

  const fromEnv = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  const isProd = process.env.NODE_ENV === "production";
  if (
    fromEnv &&
    (!isProd ||
      (!fromEnv.includes("localhost") &&
        !fromEnv.includes("127.0.0.1") &&
        fromEnv !== "https://omniforge.vercel.app"))
  ) {
    return fromEnv;
  }

  const fromVercelPreview = normalizeOrigin(process.env.VERCEL_URL);
  if (fromVercelPreview) return fromVercelPreview;

  return isProd ? "https://omniforge-mu.vercel.app" : "http://localhost:3000";
}

export async function sendWelcomeEmail(
  recipient: { email: string; displayName?: string; role?: UserRole },
  brandName = "OMNIFORGE",
  appBaseUrl?: string
): Promise<{ sent: boolean; error?: string }> {
  const to = recipient.email.trim().toLowerCase();
  if (!to || !to.includes("@")) {
    return { sent: false, error: "Invalid recipient email." };
  }

  if (!isMailerConfigured()) {
    return {
      sent: false,
      error: "Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured.",
    };
  }

  const { user: senderEmail } = getGmailCredentials();
  const transporter = createGmailTransporter();
  const appUrl = resolvePublicAppUrl(appBaseUrl);
  const name = (recipient.displayName || to.split("@")[0]).trim();

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:16px;border:1px solid #1F2430;max-width:640px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#7C3AED22;border:1px solid #7C3AED66;color:#C4B5FD;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;">
        Welcome to ${escapeHtml(brandName)} · Everything Services
      </div>
      <h1 style="color:#FFFFFF;font-size:24px;margin:18px 0 10px;">
        Thank you for using the ${escapeHtml(brandName)} website!
      </h1>
      <p style="color:#D1D5DB;font-size:15px;line-height:1.65;margin:0 0 18px;">
        Hi ${escapeHtml(name)},
      </p>
      <p style="color:#D1D5DB;font-size:14px;line-height:1.7;margin:0 0 20px;">
        Thank you for registering and signing in to ${escapeHtml(brandName)}. We appreciate you choosing our platform for IoT solutions, website development, video editing, room decoration, and custom creative engineering.
      </p>
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:18px;margin-bottom:24px;">
        <p style="color:#A78BFA;font-weight:600;font-size:13px;margin:0 0 8px;">What you can do right now:</p>
        <ul style="color:#E5E7EB;font-size:13px;line-height:1.75;margin:0;padding-left:18px;">
          <li>Explore our dynamic services and portfolio showcases on the home page.</li>
          <li>Click <strong>Hire Us</strong> anytime to submit your project requirements.</li>
          <li>Track your service requests and post verified project reviews from <strong>Settings &amp; Track</strong>.</li>
        </ul>
      </div>
      <div style="margin-bottom:24px;">
        <a href="${escapeHtml(appUrl)}/#services" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;margin-right:10px;">
          Explore Services →
        </a>
        <a href="${escapeHtml(appUrl)}/client" style="display:inline-block;background:#161923;color:#E5E7EB;text-decoration:none;font-weight:600;padding:12px 18px;border-radius:10px;border:1px solid #2D3343;">
          Track Your Services
        </a>
      </div>
      <p style="color:#6B7280;font-size:12px;margin:0;border-top:1px solid #1F2430;padding-top:16px;">
        Sent automatically upon your first sign-in at ${escapeHtml(brandName)} (${escapeHtml(senderEmail)}).
      </p>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"${brandName}" <${senderEmail}>`,
      to,
      subject: `Welcome to ${brandName} — Thank you for joining us!`,
      html,
    });
    return { sent: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send welcome email.";
    return { sent: false, error: message };
  }
}

export async function sendLeadNotificationEmail(
  lead: LeadItem,
  recipientEmails: string[],
  brandName = "OMNIFORGE",
  appBaseUrl?: string
): Promise<{ sent: boolean; recipients: string[]; error?: string }> {
  const fallback = process.env.ADMIN_NOTIFICATION_EMAIL;
  const recipients = Array.from(
    new Set(
      [...recipientEmails, ...(fallback ? [fallback] : [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e && e.includes("@"))
    )
  );

  if (recipients.length === 0) {
    return {
      sent: false,
      recipients: [],
      error: "No admin notification recipient emails configured.",
    };
  }

  if (!isMailerConfigured()) {
    return {
      sent: false,
      recipients,
      error: "Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured.",
    };
  }

  const { user: senderEmail } = getGmailCredentials();
  const transporter = createGmailTransporter();

  const appUrl = resolvePublicAppUrl(appBaseUrl);
  const servicesList =
    lead.serviceTitles.length > 0 ? lead.serviceTitles.join(", ") : "Custom Inquiry";

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:16px;border:1px solid #1F2430;max-width:640px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#7C3AED22;border:1px solid #7C3AED66;color:#C4B5FD;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;">
        New Client Lead · ${escapeHtml(brandName)}
      </div>
      <h1 style="color:#FFFFFF;font-size:24px;margin:16px 0 8px;">New "Hire Us" Project Inquiry</h1>
      <p style="color:#9CA3AF;font-size:14px;margin:0 0 24px;">
        A potential client just submitted a project brief on ${escapeHtml(brandName)}.
      </p>
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:20px;margin-bottom:20px;">
        <p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Client:</strong> ${escapeHtml(lead.clientName)} (${escapeHtml(lead.clientEmail)})</p>
        ${lead.company ? `<p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Company:</strong> ${escapeHtml(lead.company)}</p>` : ""}
        ${lead.clientPhone ? `<p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Phone:</strong> ${escapeHtml(lead.clientPhone)}</p>` : ""}
        <p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Services:</strong> ${escapeHtml(servicesList)}</p>
        <p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Budget:</strong> ${escapeHtml(lead.budget || "Not specified")}</p>
        <p style="margin:0;"><strong style="color:#A78BFA;">Timeline:</strong> ${escapeHtml(lead.timeline || "Flexible")}</p>
      </div>
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:20px;margin-bottom:24px;">
        <p style="color:#A78BFA;font-weight:600;margin:0 0 8px;">Project Requirements:</p>
        <p style="color:#E5E7EB;white-space:pre-wrap;line-height:1.6;margin:0;">${escapeHtml(lead.requirements)}</p>
      </div>
      <a href="${escapeHtml(appUrl)}/admin?tab=leads" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">
        Open Lead in Admin Panel →
      </a>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"${brandName} Leads" <${senderEmail}>`,
      to: recipients.join(", "),
      replyTo: lead.clientEmail,
      subject: `[${brandName}] New Lead: ${lead.clientName} — ${servicesList}`,
      html,
    });
    return { sent: true, recipients };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send Gmail SMTP email.";
    return { sent: false, recipients, error: message };
  }
}

export async function sendClientAnnouncementEmail(
  options: {
    recipients: string[];
    subject: string;
    headline: string;
    message: string;
    badgeText?: string;
    serviceTitle?: string;
    ctaLabel?: string;
    ctaPath?: string;
  },
  brandName = "OMNIFORGE",
  appBaseUrl?: string
): Promise<{
  sent: boolean;
  sentCount: number;
  failedCount: number;
  recipients: string[];
  error?: string;
}> {
  const uniqueRecipients = Array.from(
    new Set(
      options.recipients
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e && e.includes("@"))
    )
  );

  if (uniqueRecipients.length === 0) {
    return {
      sent: false,
      sentCount: 0,
      failedCount: 0,
      recipients: [],
      error: "No valid active client email addresses selected.",
    };
  }

  if (!isMailerConfigured()) {
    return {
      sent: false,
      sentCount: 0,
      failedCount: uniqueRecipients.length,
      recipients: uniqueRecipients,
      error: "Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured.",
    };
  }

  const { user: senderEmail } = getGmailCredentials();
  const transporter = createGmailTransporter();
  const appUrl = resolvePublicAppUrl(appBaseUrl);

  const rawPath = (options.ctaPath || "/#services").trim();
  const ctaHref = /^https?:\/\//i.test(rawPath)
    ? rawPath
    : `${appUrl}${rawPath.startsWith("/") ? rawPath : `/${rawPath}`}`;
  const ctaLabel = (options.ctaLabel || "Explore Services →").trim();
  const badgeText = (
    options.badgeText ||
    (options.serviceTitle ? `New Launch · ${options.serviceTitle}` : `Update · ${brandName}`)
  ).trim();
  const formattedMessage = escapeHtml(options.message).replace(/\r?\n/g, "<br />");

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:16px;border:1px solid #1F2430;max-width:640px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#7C3AED22;border:1px solid #7C3AED66;color:#C4B5FD;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;">
        ${escapeHtml(badgeText)}
      </div>
      <h1 style="color:#FFFFFF;font-size:24px;margin:18px 0 12px;line-height:1.3;">
        ${escapeHtml(options.headline || options.subject)}
      </h1>
      ${
        options.serviceTitle
          ? `<div style="background:#161923;border:1px solid #7C3AED44;border-radius:12px;padding:12px 16px;margin-bottom:18px;font-size:13px;color:#DDD6FE;">
               <strong style="color:#A78BFA;">Featured Service:</strong> ${escapeHtml(options.serviceTitle)}
             </div>`
          : ""
      }
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:20px;margin-bottom:24px;color:#E5E7EB;font-size:14px;line-height:1.7;">
        ${formattedMessage}
      </div>
      <div style="margin-bottom:24px;">
        <a href="${escapeHtml(ctaHref)}" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;margin-right:10px;">
          ${escapeHtml(ctaLabel)}
        </a>
        <a href="${escapeHtml(appUrl)}/client" style="display:inline-block;background:#161923;color:#E5E7EB;text-decoration:none;font-weight:600;padding:12px 18px;border-radius:10px;border:1px solid #2D3343;">
          Client Portal &amp; Track
        </a>
      </div>
      <p style="color:#6B7280;font-size:12px;margin:0;border-top:1px solid #1F2430;padding-top:16px;">
        Sent from ${escapeHtml(brandName)} (${escapeHtml(senderEmail)}). Visit anytime at ${escapeHtml(appUrl)}.
      </p>
    </div>
  `;

  // Send individually if 1 recipient; use BCC batches of 40 for privacy across multiple clients.
  const BATCH_SIZE = 40;
  let sentCount = 0;
  let failedCount = 0;
  let lastError = "";

  for (let i = 0; i < uniqueRecipients.length; i += BATCH_SIZE) {
    const batch = uniqueRecipients.slice(i, i + BATCH_SIZE);
    try {
      await transporter.sendMail({
        from: `"${brandName}" <${senderEmail}>`,
        to: batch.length === 1 ? batch[0] : senderEmail,
        bcc: batch.length > 1 ? batch.join(", ") : undefined,
        subject: options.subject,
        html,
      });
      sentCount += batch.length;
    } catch (err) {
      failedCount += batch.length;
      lastError = err instanceof Error ? err.message : "Failed to send batch notification.";
    }
  }

  return {
    sent: sentCount > 0 && failedCount === 0,
    sentCount,
    failedCount,
    recipients: uniqueRecipients,
    error: lastError || undefined,
  };
}
