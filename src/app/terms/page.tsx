import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";

export const metadata: Metadata = {
  title: "Terms of Service — OMNIFORGE",
  description:
    "Terms governing use of the OMNIFORGE service catalog, quote requests, project portals, and uploaded assets.",
};

export default function TermsOfServicePage() {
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
          <Link href="/privacy" className="text-xs text-violet-300 hover:text-white transition">
            Privacy Policy
          </Link>
        </div>

        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Platform Terms
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Terms of Service
          </h1>
          <p className="text-xs sm:text-sm text-gray-400">
            Last updated: December 2026 · OMNIFORGE Multi-Service Studio Platform
          </p>
        </header>

        <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-7 space-y-6 text-sm leading-relaxed text-gray-300">
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">1. Service Catalog &amp; Quotes</h2>
            <p>
              OMNIFORGE showcases IoT, Web Development, Video Editing, Room Decoration, and related
              custom engineering capabilities. Displayed turnaround estimates and starting rates
              are informational only; submitting a project request through &ldquo;Hire Us&rdquo; initiates a
              direct proposal discussion and does not execute an online payment or binding charge.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">2. Accounts &amp; Role Access</h2>
            <p>
              Users are responsible for keeping access to their email inbox and Google account
              secure. Role permissions (Admin, Member, Client) are enforced server-side. Any
              attempt to bypass authentication, probe private endpoints, abuse OTP delivery, or
              upload malicious files is prohibited and may result in immediate account suspension.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">3. User Uploads &amp; Reviews</h2>
            <p>
              By submitting project briefs, attachments, deliverables, or client reviews, you
              confirm you have the right to share those materials and grant OMNIFORGE permission to
              process them solely for fulfilling your project request or displaying approved public
              testimonials. Submitted reviews may require Admin moderation prior to public display.
            </p>
          </div>

          <div className="space-y-2">
            <h2 className="text-base font-semibold text-white">4. Intellectual Property</h2>
            <p>
              All OMNIFORGE brand assets, website layouts, original project showcases, and
              deliverable workflows remain the intellectual property of their respective owners or
              licensed clients as defined in individual project agreements.
            </p>
          </div>

          <div className="space-y-2 border-t border-white/[0.06] pt-4">
            <h2 className="text-base font-semibold text-white">5. Questions &amp; Updates</h2>
            <p>
              We may revise these terms as platform capabilities evolve. Questions may be directed
              to{" "}
              <a
                href="mailto:omniforgesupport@gmail.com"
                className="text-violet-300 hover:underline"
              >
                omniforgesupport@gmail.com
              </a>
              .
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
