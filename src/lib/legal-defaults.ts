export const DEFAULT_PRIVACY_POLICY_TEXT = `## 1. Information We Collect
We collect only the information needed to authenticate your workspace access, respond to project inquiries, deliver ordered studio services, process product orders, and maintain platform security:
- Account Information: Email address, display name, profile photo URL (when signing in with Google), role assignment (Client, Team Member, or Admin), and session metadata.
- Project Inquiries ("Hire Us"): Name, email ID, optional contact info, selected service, and requirement description.
- Direct Buy Orders: Name, mobile number, delivery address, pin code, and UPI transaction reference (UTR).
- Project Collaboration & Files: Messages sent inside your project threads, submitted reviews/feedback, and files or attachments uploaded to messaging threads or project deliverables.
- Security & Diagnostic Logs: Redacted rate-limit counters and sanitized error telemetry (with emails, tokens, and credentials stripped).

## 2. How We Use Information
- Authenticating users via Google Sign-In or 30-second Email OTP.
- Routing, reviewing, and delivering Web, IoT, Video, and Room Decoration projects.
- Verifying and dispatching Direct Buy product orders.
- Sending transactional notices (login OTPs, inquiry alerts, verified deliverables).
- Sending studio service updates (with one-click opt-out included in broadcasts).
- Protecting APIs against automated spam, abuse, and unauthorized access.

## 3. Cookies & Browser Storage
We use strictly necessary security cookies (omniforge_session, omniforge_mfa, and omniforge_csrf) plus temporary sessionStorage caches to keep your session authenticated and responsive. We do not run advertising pixels, cross-site trackers, or behavioral analytics cookies.

## 4. Retention & Your Account Deletion Rights
One-time OTP codes expire automatically in 30 seconds. You may delete your account at any time from Client Portal -> Account & Settings, which removes your user profile and authentication credentials and anonymizes your contact identifiers on archived studio workflow records.

## 5. Privacy & Security Contact
For data export, removal inquiries, or responsible vulnerability reports, contact omniforgesupport@gmail.com.`;

export const DEFAULT_TERMS_OF_SERVICE_TEXT = `## 1. Service Catalog, Quotes & Direct Buy Orders
OMNIFORGE showcases IoT, Web Development, Photos & Video Editing, Room Decoration, and ready-to-buy products in INR (₹). Displayed turnaround estimates and starting rates are informational; submitting a project request through "Hire Us" initiates a proposal discussion. Product purchases use the displayed INR price plus applicable shipping charges and are verified manually after payment reference submission.

## 2. Accounts & Role Access
Users are responsible for keeping access to their email inbox and Google account secure. Role permissions (Admin, Member, Client) are enforced server-side. Any attempt to bypass authentication, probe private endpoints, abuse OTP delivery, or upload malicious files is prohibited and may result in immediate account suspension.

## 3. User Uploads & Reviews
By submitting project briefs, attachments, deliverables, or client reviews, you confirm you have the right to share those materials and grant OMNIFORGE permission to process them solely for fulfilling your project request or displaying approved public testimonials. Submitted reviews may require Admin moderation prior to public display.

## 4. Intellectual Property
All OMNIFORGE brand assets, website layouts, original project showcases, and deliverable workflows remain the intellectual property of their respective owners or licensed clients as defined in individual project agreements.

## 5. Questions & Updates
We may revise these terms as platform capabilities evolve. Questions may be directed to omniforgesupport@gmail.com.`;

export interface LegalSection {
  heading: string;
  blocks: Array<{ type: "paragraph"; text: string } | { type: "list"; items: string[] }>;
}

/**
 * Safely parses plain markdown-like sections (`## Heading`, `- bullet`, paragraphs)
 * into structured React nodes without ever using `dangerouslySetInnerHTML`.
 */
export function parseLegalSections(raw: string): LegalSection[] {
  const lines = String(raw || "").replace(/\r\n/g, "\n").split("\n");
  const sections: LegalSection[] = [];
  let current: LegalSection | null = null;

  const ensureSection = () => {
    if (!current) {
      current = { heading: "", blocks: [] };
      sections.push(current);
    }
    return current;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith("## ")) {
      current = { heading: line.slice(3).trim(), blocks: [] };
      sections.push(current);
      continue;
    }

    const sec = ensureSection();
    if (line.startsWith("- ") || line.startsWith("* ")) {
      const itemText = line.slice(2).trim();
      const last = sec.blocks[sec.blocks.length - 1];
      if (last && last.type === "list") {
        last.items.push(itemText);
      } else {
        sec.blocks.push({ type: "list", items: [itemText] });
      }
      continue;
    }

    sec.blocks.push({ type: "paragraph", text: line });
  }

  return sections;
}
