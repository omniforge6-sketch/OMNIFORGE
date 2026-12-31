import nodemailer, { type SendMailOptions } from "nodemailer";
import { createUnsubscribeToken } from "@/lib/marketing-optout";
import { retryWithBackoff } from "@/lib/resilience";
import {
  isValidEmailAddress,
  sanitizeHttpUrl,
  stripHeaderControlChars,
} from "@/lib/validation";
import type { LeadItem, UserRole } from "@/types/domain";

async function sendMailWithRetry(
  transporter: ReturnType<typeof nodemailer.createTransport>,
  mailOptions: SendMailOptions,
  options?: { maxAttempts?: number; deadlineMs?: number }
) {
  return retryWithBackoff(() => transporter.sendMail(mailOptions), {
    maxAttempts: options?.maxAttempts ?? 3,
    baseDelayMs: 300,
    maxDelayMs: 2500,
    deadlineMs: options?.deadlineMs ?? 9000,
  });
}

function cleanCredential(raw?: string | null): string {
  return (raw || "").trim().replace(/^["']|["']$/g, "");
}

function getGmailCredentials() {
  const user = cleanCredential(process.env.GMAIL_USER);
  const pass = cleanCredential(process.env.GMAIL_APP_PASSWORD).replace(/\s+/g, "");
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
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

export async function verifyMailerConnection(): Promise<{
  ok: boolean;
  error?: string;
}> {
  if (!isMailerConfigured()) {
    return { ok: false, error: "Mailer credentials not configured." };
  }
  const transporter = createGmailTransporter();
  try {
    await Promise.race([
      transporter.verify(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error("SMTP verify timeout")), 5000);
      }),
    ]);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "SMTP verify failed",
    };
  } finally {
    transporter.close();
  }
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
  const trimmed = cleanCredential(raw);
  if (!trimmed) return undefined;
  const hostCandidate = trimmed.replace(/^https?:\/\//i, "").split("/")[0]?.split(":")[0]?.toLowerCase();
  const isLocalHost = hostCandidate === "localhost" || hostCandidate === "127.0.0.1";
  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : isLocalHost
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

function getTrustedConfiguredOrigins(): string[] {
  return [
    normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL),
    normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL),
    normalizeOrigin(process.env.VERCEL_URL),
  ].filter((v): v is string => Boolean(v));
}

export function getRequestBaseUrl(req?: {
  headers?: { get(name: string): string | null };
  nextUrl?: { origin?: string };
}): string | undefined {
  if (!req) return undefined;
  const headers = req.headers;

  const nextUrlOrigin = normalizeOrigin(req.nextUrl?.origin);
  const trustedOrigins = getTrustedConfiguredOrigins();

  const forwardedHost = headers?.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = headers?.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwardedHost) {
    const hostname = forwardedHost.split(":")[0]?.toLowerCase();
    const proto =
      forwardedProto === "http" || forwardedProto === "https"
        ? forwardedProto
        : hostname === "localhost" || hostname === "127.0.0.1"
          ? "http"
          : "https";
    const origin = normalizeOrigin(`${proto}://${forwardedHost}`);
    if (
      origin &&
      (trustedOrigins.includes(origin) ||
        origin === nextUrlOrigin ||
        hostname === "localhost" ||
        hostname === "127.0.0.1")
    ) {
      return origin;
    }
  }

  const host = headers?.get("host")?.split(",")[0]?.trim();
  if (host) {
    const hostname = host.split(":")[0]?.toLowerCase();
    const proto =
      hostname === "localhost" || hostname === "127.0.0.1" ? "http" : "https";
    const origin = normalizeOrigin(`${proto}://${host}`);
    if (
      origin &&
      (trustedOrigins.includes(origin) ||
        origin === nextUrlOrigin ||
        hostname === "localhost" ||
        hostname === "127.0.0.1")
    ) {
      return origin;
    }
  }

  return nextUrlOrigin;
}

export function resolvePublicAppUrl(requestOrigin?: string): string {
  const fromVercelProd = normalizeOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL);
  const fromEnv = normalizeOrigin(process.env.NEXT_PUBLIC_APP_URL);
  const isProd = process.env.NODE_ENV === "production";

  if (fromEnv && (!isProd || (!fromEnv.includes("localhost") && !fromEnv.includes("127.0.0.1")))) {
    return fromEnv;
  }

  if (fromVercelProd) return fromVercelProd;

  const fromRequest = normalizeOrigin(requestOrigin);
  if (fromRequest) return fromRequest;

  const fromVercelPreview = normalizeOrigin(process.env.VERCEL_URL);
  if (fromVercelPreview) return fromVercelPreview;

  return fromEnv || "http://localhost:3000";
}

export async function sendWelcomeEmail(
  recipient: { email: string; displayName?: string; role?: UserRole },
  brandName = "OMNIFORGE",
  appBaseUrl?: string
): Promise<{ sent: boolean; error?: string }> {
  const to = recipient.email.trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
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

  const safeBrand = stripHeaderControlChars(brandName) || "OMNIFORGE";
  try {
    await sendMailWithRetry(transporter, {
      from: `"${safeBrand}" <${senderEmail}>`,
      to,
      subject: `Welcome to ${safeBrand} — Thank you for joining us!`,
      html,
    });
    return { sent: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to send welcome email.";
    return { sent: false, error: message };
  } finally {
    transporter.close();
  }
}

export async function sendLeadNotificationEmail(
  lead: LeadItem,
  recipientEmails: string[],
  brandName = "OMNIFORGE",
  appBaseUrl?: string
): Promise<{ sent: boolean; recipients: string[]; error?: string }> {
  const fallbackRaw = cleanCredential(process.env.ADMIN_NOTIFICATION_EMAIL);
  const fallback =
    fallbackRaw && fallbackRaw.toLowerCase() !== "yourstudio@gmail.com"
      ? fallbackRaw
      : "";
  const recipients = Array.from(
    new Set(
      [...recipientEmails, ...(fallback ? [fallback] : [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => isValidEmailAddress(e))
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
        ${lead.clientPhone ? `<p style="margin:0 0 10px;"><strong style="color:#A78BFA;">Contact:</strong> ${escapeHtml(lead.clientPhone)}</p>` : ""}
        <p style="margin:0${lead.budget || lead.timeline ? " 0 10px" : ""};"><strong style="color:#A78BFA;">Service:</strong> ${escapeHtml(servicesList)}</p>
        ${lead.budget ? `<p style="margin:0${lead.timeline ? " 0 10px" : ""};"><strong style="color:#A78BFA;">Budget:</strong> ${escapeHtml(lead.budget)}</p>` : ""}
        ${lead.timeline ? `<p style="margin:0;"><strong style="color:#A78BFA;">Timeline:</strong> ${escapeHtml(lead.timeline)}</p>` : ""}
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

  const safeBrand = stripHeaderControlChars(brandName) || "OMNIFORGE";
  const safeClient = stripHeaderControlChars(lead.clientName) || "Client";
  const safeServices = stripHeaderControlChars(servicesList) || "Inquiry";
  try {
    await sendMailWithRetry(transporter, {
      from: `"${safeBrand} Leads" <${senderEmail}>`,
      to: recipients.join(", "),
      replyTo: isValidEmailAddress(lead.clientEmail) ? lead.clientEmail : undefined,
      subject: `[${safeBrand}] New Lead: ${safeClient} — ${safeServices}`,
      html,
    });
    return { sent: true, recipients };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to send Gmail SMTP email.";
    return { sent: false, recipients, error: message };
  } finally {
    transporter.close();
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
        .filter((e) => isValidEmailAddress(e))
    )
  );

  if (uniqueRecipients.length === 0) {
    return {
      sent: false,
      sentCount: 0,
      failedCount: 0,
      recipients: [],
      error: "No valid recipient email addresses found.",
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
  const safeCtaPath =
    rawPath.startsWith("/") && !rawPath.startsWith("//") && !rawPath.startsWith("/\\")
      ? rawPath
      : "/#services";
  const ctaHref = `${appUrl}${safeCtaPath}`;
  const ctaLabel = (options.ctaLabel || "Explore Services →").trim();
  const badgeText = (
    options.badgeText ||
    (options.serviceTitle ? `New Launch · ${options.serviceTitle}` : `Update · ${brandName}`)
  ).trim();
  const formattedMessage = escapeHtml(options.message).replace(/\r?\n/g, "<br />");

  const renderHtml = (unsubscribeUrl: string) => `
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
      <p style="color:#6B7280;font-size:12px;margin:0;border-top:1px solid #1F2430;padding-top:16px;line-height:1.6;">
        Sent from ${escapeHtml(brandName)} (${escapeHtml(senderEmail)}). Visit anytime at ${escapeHtml(appUrl)}.<br />
        Prefer not to receive promotional updates? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#A78BFA;text-decoration:underline;">Unsubscribe</a> · <a href="${escapeHtml(appUrl)}/privacy" style="color:#9CA3AF;text-decoration:underline;">Privacy Policy</a>
      </p>
    </div>
  `;

  // Use personalized one-click unsubscribe emails for small broadcasts (<=12 recipients);
  // fall back to BCC privacy batches of 40 for larger audiences within serverless timeouts.
  const BATCH_SIZE = 40;
  let sentCount = 0;
  let failedCount = 0;
  let lastError = "";

  const safeBrand = stripHeaderControlChars(brandName) || "OMNIFORGE";
  const safeSubject = stripHeaderControlChars(options.subject) || `${safeBrand} Update`;
  try {
    if (uniqueRecipients.length <= 12) {
      for (let i = 0; i < uniqueRecipients.length; i++) {
        const recipient = uniqueRecipients[i];
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
        const token = createUnsubscribeToken(recipient);
        const unsubUrl = `${appUrl}/unsubscribe?token=${encodeURIComponent(token)}`;
        try {
          await sendMailWithRetry(transporter, {
            from: `"${safeBrand}" <${senderEmail}>`,
            to: recipient,
            subject: safeSubject,
            headers: {
              "List-Unsubscribe": `<${unsubUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
            html: renderHtml(unsubUrl),
          });
          sentCount += 1;
        } catch (err) {
          failedCount += 1;
          lastError = err instanceof Error ? err.message : "Failed to send notification.";
        }
      }
    } else {
      const settingsUnsubUrl = `${appUrl}/client?tab=settings`;
      const sharedHtml = renderHtml(settingsUnsubUrl);
      for (let i = 0; i < uniqueRecipients.length; i += BATCH_SIZE) {
        const batch = uniqueRecipients.slice(i, i + BATCH_SIZE);
        if (i > 0) {
          await new Promise((resolve) => setTimeout(resolve, 250));
        }
        try {
          await sendMailWithRetry(transporter, {
            from: `"${safeBrand}" <${senderEmail}>`,
            to: batch.length === 1 ? batch[0] : senderEmail,
            bcc: batch.length > 1 ? batch.join(", ") : undefined,
            subject: safeSubject,
            headers: {
              "List-Unsubscribe": `<${settingsUnsubUrl}>`,
            },
            html: sharedHtml,
          });
          sentCount += batch.length;
        } catch (err) {
          failedCount += batch.length;
          lastError = err instanceof Error ? err.message : "Failed to send batch notification.";
        }
      }
    }
  } finally {
    transporter.close();
  }

  return {
    sent: sentCount > 0 && failedCount === 0,
    sentCount,
    failedCount,
    recipients: uniqueRecipients,
    error: lastError || undefined,
  };
}

export async function sendVerifiedDeliveryEmail(params: {
  clientEmail: string;
  clientName?: string;
  projectTitle: string;
  summary: string;
  liveUrl?: string;
  brandName?: string;
  appBaseUrl?: string;
}): Promise<{ sent: boolean; error?: string }> {
  if (!isMailerConfigured() || !isValidEmailAddress(params.clientEmail)) {
    return { sent: false, error: "Mailer not configured or missing client email." };
  }
  const { user: senderEmail } = getGmailCredentials();
  const brandName = stripHeaderControlChars(params.brandName || "") || "OMNIFORGE";
  const appUrl = resolvePublicAppUrl(params.appBaseUrl);
  const safeLiveUrl = sanitizeHttpUrl(params.liveUrl);
  const transporter = createGmailTransporter();

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:28px;border-radius:16px;border:1px solid #1F2430;max-width:620px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#10B98122;border:1px solid #10B98166;color:#6EE7B7;border-radius:999px;font-size:12px;font-weight:600;text-transform:uppercase;">
        Verified Deliverable Ready
      </div>
      <h1 style="color:#FFFFFF;font-size:22px;margin:16px 0 8px;">${escapeHtml(params.projectTitle)}</h1>
      <p style="color:#9CA3AF;font-size:14px;margin:0 0 16px;">Hi ${escapeHtml(params.clientName || "Client")}, our Admin team has verified and delivered your project output directly to your ${escapeHtml(brandName)} Message Box.</p>
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:16px;margin-bottom:20px;color:#E5E7EB;font-size:14px;line-height:1.6;">
        ${escapeHtml(params.summary).replace(/\r?\n/g, "<br />")}
      </div>
      <div>
        <a href="${escapeHtml(appUrl)}/client?tab=messages" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;margin-right:10px;">
          Open Client Message Box →
        </a>
        ${
          safeLiveUrl
            ? `<a href="${escapeHtml(safeLiveUrl)}" style="display:inline-block;background:#161923;color:#E5E7EB;text-decoration:none;font-weight:600;padding:12px 18px;border-radius:10px;border:1px solid #2D3343;">View Live Result</a>`
            : ""
        }
      </div>
    </div>
  `;

  try {
    await sendMailWithRetry(transporter, {
      from: `"${brandName}" <${senderEmail}>`,
      to: params.clientEmail.trim().toLowerCase(),
      subject: `[${brandName}] Verified Result Delivered: ${stripHeaderControlChars(params.projectTitle)}`,
      html,
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Failed to email client delivery notice.",
    };
  } finally {
    transporter.close();
  }
}

export async function sendEmailOtpMail(params: {
  email: string;
  code: string;
  expirySeconds?: number;
  brandName?: string;
  appBaseUrl?: string;
}): Promise<{ sent: boolean; error?: string }> {
  const to = params.email.trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
    return { sent: false, error: "Please enter a valid email address." };
  }
  if (!isMailerConfigured()) {
    return {
      sent: false,
      error: "Gmail SMTP credentials (GMAIL_USER / GMAIL_APP_PASSWORD) are not configured.",
    };
  }

  const { user: senderEmail } = getGmailCredentials();
  const brandName = stripHeaderControlChars(params.brandName || "") || "OMNIFORGE";
  const expirySeconds = params.expirySeconds || 30;
  const appUrl = resolvePublicAppUrl(params.appBaseUrl);
  const transporter = createGmailTransporter();

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:32px;border-radius:16px;border:1px solid #1F2430;max-width:560px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#7C3AED22;border:1px solid #7C3AED66;color:#C4B5FD;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;">
        ${escapeHtml(brandName)} · Sign-In Verification
      </div>
      <h1 style="color:#FFFFFF;font-size:22px;margin:18px 0 8px;">Your One-Time Login Code</h1>
      <p style="color:#D1D5DB;font-size:14px;line-height:1.6;margin:0 0 20px;">
        Enter this 6-digit verification code on the ${escapeHtml(brandName)} login page to sign in cleanly with your email:
      </p>
      <div style="background:#11131A;border:1px solid #7C3AED88;border-radius:14px;padding:22px;text-align:center;margin-bottom:20px;">
        <span style="display:inline-block;font-family:'JetBrains Mono',Consolas,monospace;font-size:34px;font-weight:700;letter-spacing:0.28em;color:#FFFFFF;">
          ${escapeHtml(params.code)}
        </span>
      </div>
      <p style="color:#9CA3AF;font-size:13px;line-height:1.6;margin:0 0 18px;">
        This code is valid for only <strong style="color:#FFFFFF;">${expirySeconds} seconds</strong> and works once. If you did not request this login code, you can safely ignore this email.
      </p>
      <p style="color:#6B7280;font-size:12px;margin:0;border-top:1px solid #1F2430;padding-top:14px;">
        Sent from ${escapeHtml(brandName)} (${escapeHtml(appUrl)})
      </p>
    </div>
  `;

  try {
    await sendMailWithRetry(
      transporter,
      {
        from: `"${brandName}" <${senderEmail}>`,
        to,
        subject: `${params.code} is your ${brandName} login verification code`,
        text: `Your ${brandName} login verification code is ${params.code}. It is valid for only ${expirySeconds} seconds.`,
        html,
      },
      { maxAttempts: 2, deadlineMs: 4500 }
    );
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Failed to send verification code.",
    };
  } finally {
    transporter.close();
  }
}

export async function sendMemberSubmissionNotificationEmail(params: {
  itemType: "service" | "product" | "project";
  itemTitle: string;
  category: string;
  summary: string;
  submittedByName: string;
  submittedByEmail: string;
  recipientEmails: string[];
  brandName?: string;
  appBaseUrl?: string;
}): Promise<{ sent: boolean; recipients: string[]; error?: string }> {
  const fallbackRaw = cleanCredential(process.env.ADMIN_NOTIFICATION_EMAIL);
  const fallback =
    fallbackRaw && fallbackRaw.toLowerCase() !== "yourstudio@gmail.com"
      ? fallbackRaw
      : "";
  const recipients = Array.from(
    new Set(
      [...params.recipientEmails, ...(fallback ? [fallback] : [])]
        .map((e) => e.trim().toLowerCase())
        .filter((e) => isValidEmailAddress(e))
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
  const brandName = stripHeaderControlChars(params.brandName || "") || "OMNIFORGE";
  const appUrl = resolvePublicAppUrl(params.appBaseUrl);
  const transporter = createGmailTransporter();

  const typeLabel =
    params.itemType === "service"
      ? "Service"
      : params.itemType === "product"
        ? "Product"
        : "Portfolio Project";

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:28px;border-radius:16px;border:1px solid #1F2430;max-width:640px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#F59E0B22;border:1px solid #F59E0B66;color:#FDE68A;border-radius:999px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;">
        Member Submission · Pending Admin Approval
      </div>
      <h1 style="color:#FFFFFF;font-size:22px;margin:16px 0 8px;">
        New ${escapeHtml(typeLabel)} Waiting for Review
      </h1>
      <p style="color:#9CA3AF;font-size:14px;margin:0 0 18px;">
        Team member <strong style="color:#FFFFFF;">${escapeHtml(params.submittedByName)}</strong> (${escapeHtml(params.submittedByEmail)}) submitted a new ${escapeHtml(typeLabel.toLowerCase())}. Nothing is published on the website until you edit and approve it.
      </p>
      <div style="background:#11131A;border:1px solid #1F2430;border-radius:12px;padding:18px;margin-bottom:20px;">
        <p style="margin:0 0 8px;"><strong style="color:#A78BFA;">Title:</strong> ${escapeHtml(params.itemTitle)}</p>
        <p style="margin:0 0 8px;"><strong style="color:#A78BFA;">Category:</strong> ${escapeHtml(params.category)}</p>
        <p style="margin:0;color:#D1D5DB;font-size:13px;line-height:1.6;"><strong style="color:#A78BFA;">Overview:</strong> ${escapeHtml(params.summary)}</p>
      </div>
      <a href="${escapeHtml(appUrl)}/admin?tab=approvals" style="display:inline-block;background:#7C3AED;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px;">
        Review, Edit &amp; Approve on Website →
      </a>
    </div>
  `;

  const safeTitle = stripHeaderControlChars(params.itemTitle) || typeLabel;
  try {
    await sendMailWithRetry(transporter, {
      from: `"${brandName} Approvals" <${senderEmail}>`,
      to: recipients.join(", "),
      replyTo: isValidEmailAddress(params.submittedByEmail)
        ? params.submittedByEmail
        : undefined,
      subject: `[${brandName}] Approval Needed: New ${typeLabel} "${safeTitle}"`,
      html,
    });
    return { sent: true, recipients };
  } catch (err) {
    return {
      sent: false,
      recipients,
      error:
        err instanceof Error
          ? err.message
          : "Failed to send admin approval email.",
    };
  } finally {
    transporter.close();
  }
}

export async function sendAdminSecurityAlertEmail(params: {
  email: string;
  eventTitle: string;
  summary: string;
  brandName?: string;
}): Promise<{ sent: boolean; error?: string }> {
  const to = params.email.trim().toLowerCase();
  if (!isMailerConfigured() || !isValidEmailAddress(to)) {
    return { sent: false, error: "Mailer unavailable or invalid email." };
  }

  const { user: senderEmail } = getGmailCredentials();
  const brandName = stripHeaderControlChars(params.brandName || "") || "OMNIFORGE";
  const transporter = createGmailTransporter();

  const html = `
    <div style="background:#0B0C10;color:#E5E7EB;font-family:Inter,Arial,sans-serif;padding:28px;border-radius:16px;border:1px solid #1F2430;max-width:600px;margin:0 auto;">
      <div style="display:inline-block;padding:6px 12px;background:#7C3AED22;border:1px solid #7C3AED66;color:#C4B5FD;border-radius:999px;font-size:12px;font-weight:600;text-transform:uppercase;">
        ${escapeHtml(brandName)} · Security Alert
      </div>
      <h1 style="color:#FFFFFF;font-size:20px;margin:16px 0 8px;">
        ${escapeHtml(params.eventTitle)}
      </h1>
      <p style="color:#D1D5DB;font-size:14px;line-height:1.6;margin:0 0 18px;">
        ${escapeHtml(params.summary)}
      </p>
      <p style="color:#9CA3AF;font-size:12px;margin:0;border-top:1px solid #1F2430;padding-top:14px;">
        If you did not authorize this security change, immediately review your Admin role list and revoke active sessions.
      </p>
    </div>
  `;

  try {
    await sendMailWithRetry(transporter, {
      from: `"${brandName} Security" <${senderEmail}>`,
      to,
      subject: `[${brandName} Security] ${stripHeaderControlChars(params.eventTitle)}`,
      html,
    });
    return { sent: true };
  } catch (err) {
    return {
      sent: false,
      error: err instanceof Error ? err.message : "Failed to send security notice.",
    };
  } finally {
    transporter.close();
  }
}
