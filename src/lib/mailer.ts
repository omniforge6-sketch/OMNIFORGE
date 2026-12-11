import nodemailer from "nodemailer";
import type { LeadItem } from "@/types/domain";

export function isMailerConfigured(): boolean {
  const user = process.env.GMAIL_USER || "";
  const pass = process.env.GMAIL_APP_PASSWORD || "";
  return Boolean(
    user &&
      pass &&
      user !== "yourstudio@gmail.com" &&
      !pass.includes("xxxx")
  );
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

export async function sendLeadNotificationEmail(
  lead: LeadItem,
  recipientEmails: string[],
  brandName = "OMNIFORGE"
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

  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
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
      from: `"${brandName} Leads" <${process.env.GMAIL_USER}>`,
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
