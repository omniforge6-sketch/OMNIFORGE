import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck, Trash2 } from "lucide-react";

export const metadata: Metadata = {
  title: "Privacy Policy — OMNIFORGE",
  description:
    "How OMNIFORGE collects, uses, protects, and deletes personal data across authentication, inquiries, project delivery, and communications.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-[100dvh] bg-[var(--of-canvas,#0B0C10)] text-gray-200 px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-gray-300 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4 text-violet-400" aria-hidden="true" />
            Back to OMNIFORGE
          </Link>
          <div className="flex items-center gap-4 text-xs text-gray-400">
            <Link href="/terms" className="hover:text-white transition">
              Terms of Service
            </Link>
            <Link href="/client?tab=settings" className="text-violet-300 hover:text-white transition">
              Manage Data &amp; Account
            </Link>
          </div>
        </div>

        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Privacy &amp; Data Handling
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Privacy Policy
          </h1>
          <p className="text-xs sm:text-sm text-gray-400">
            Last updated: December 2026 · Applies to the OMNIFORGE web application,
            client portal, inquiry forms, and transactional notifications.
          </p>
        </header>

        <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-7 space-y-6 text-sm leading-relaxed text-gray-300">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">1. Information We Collect</h2>
            <p>
              We collect only the information needed to authenticate your workspace access,
              respond to project inquiries, deliver ordered studio services, and maintain
              platform security:
            </p>
            <ul className="list-disc pl-5 space-y-1.5 text-gray-300">
              <li>
                <strong className="text-white">Account Information:</strong> Email address,
                display name, profile photo URL (when signing in with Google), role
                assignment (Client, Team Member, or Admin), and session metadata.
              </li>
              <li>
                <strong className="text-white">Project Inquiries (&ldquo;Hire Us&rdquo;):</strong>{" "}
                Name, email address, optional phone number and company name, selected services,
                budget/timeline estimates, and requirement descriptions.
              </li>
              <li>
                <strong className="text-white">Project Collaboration &amp; Files:</strong> Messages
                sent inside your project threads, submitted reviews/feedback, and files or
                attachments uploaded to messaging threads or project deliverables.
              </li>
              <li>
                <strong className="text-white">Security &amp; Diagnostic Logs:</strong> Redacted
                rate-limit counters, IP-derived anti-abuse buckets, and sanitized client error
                telemetry (with emails, tokens, and credentials automatically stripped).
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">2. How We Use Information</h2>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>Authenticating users cleanly via Google Sign-In or 30-second Email OTP.</li>
              <li>Routing, reviewing, and delivering Web, IoT, Video, and Interior projects.</li>
              <li>Sending transactional notices (login OTPs, inquiry alerts, verified deliverables).</li>
              <li>Sending studio service updates (with one-click opt-out included in broadcasts).</li>
              <li>Protecting APIs against automated spam, abuse, and unauthorized access.</li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">
              3. Third-Party Infrastructure &amp; Processors
            </h2>
            <p>
              OMNIFORGE relies on trusted infrastructure providers strictly for operating the
              platform:
            </p>
            <ul className="list-disc pl-5 space-y-1.5">
              <li>
                <strong className="text-white">Google Firebase (Auth &amp; Cloud Firestore):</strong>{" "}
                Identity verification and application database storage.
              </li>
              <li>
                <strong className="text-white">Cloudinary:</strong> Hosting showcase visuals,
                3D product models, and access-controlled private message/deliverable attachments.
              </li>
              <li>
                <strong className="text-white">Gmail SMTP (Google):</strong> Dispatching Email
                OTPs, client inquiry alerts, welcome notes, and opt-out-enabled announcements.
              </li>
              <li>
                <strong className="text-white">Vercel:</strong> Web hosting, edge routing, and TLS.
              </li>
              <li>
                <strong className="text-white">Google Gemini API (Admin-only):</strong> Used
                strictly inside the authenticated Admin Design Studio to generate UI color themes;
                client personal records and private messages are never sent to AI prompts.
              </li>
            </ul>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-violet-400" aria-hidden="true" />
              4. Cookies &amp; Browser Storage
            </h2>
            <p>
              We use strictly necessary security cookies (<code className="text-violet-300">omniforge_session</code>,{" "}
              <code className="text-violet-300">omniforge_mfa</code>, and{" "}
              <code className="text-violet-300">omniforge_csrf</code>) plus temporary{" "}
              <code className="text-violet-300">sessionStorage</code> caches to keep your session
              authenticated and responsive. We do <strong>not</strong> run advertising pixels,
              cross-site trackers, or behavioral analytics cookies.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Trash2 className="w-4 h-4 text-violet-400" aria-hidden="true" />
              5. Retention &amp; Your Account Deletion Rights
            </h2>
            <p>
              One-time OTP codes expire automatically in 30 seconds. You may delete your account
              at any time from{" "}
              <Link href="/client?tab=settings" className="text-violet-300 hover:underline">
                Client Portal → Account &amp; Settings
              </Link>
              , which removes your user profile and authentication credentials and anonymizes your
              contact identifiers on archived studio workflow records. Historical offline database
              exports may be retained temporarily for disaster recovery until rotated.
            </p>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-4">
            <h2 className="text-base font-semibold text-white">6. Privacy &amp; Security Contact</h2>
            <p>
              For data export, removal inquiries, or responsible vulnerability reports, contact{" "}
              <a
                href="mailto:omniforgesupport@gmail.com"
                className="text-violet-300 hover:underline"
              >
                omniforgesupport@gmail.com
              </a>{" "}
              or view{" "}
              <a
                href="/.well-known/security.txt"
                className="text-violet-300 hover:underline"
              >
                security.txt
              </a>
              .
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
