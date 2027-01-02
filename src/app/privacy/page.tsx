import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LegalDocumentBody } from "@/components/LegalDocumentBody";
import { getPublicShowcaseData } from "@/lib/firestore-data";
import { DEFAULT_PRIVACY_POLICY_TEXT } from "@/lib/legal-defaults";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy — OMNIFORGE",
  description:
    "How OMNIFORGE collects, uses, protects, and deletes personal data across authentication, inquiries, project delivery, and orders.",
};

export default async function PrivacyPolicyPage() {
  const data = await getPublicShowcaseData();
  const brandName = data.settings.brandName || "OMNIFORGE";
  const bodyText =
    data.settings.privacyPolicyText?.trim() || DEFAULT_PRIVACY_POLICY_TEXT;

  return (
    <main className="min-h-[100dvh] bg-[var(--of-canvas,#0B0C10)] text-gray-200 px-4 sm:px-6 lg:px-8 py-12">
      <div className="max-w-3xl mx-auto space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-gray-300 hover:text-white transition"
          >
            <ArrowLeft className="w-4 h-4 text-violet-400" aria-hidden="true" />
            Back to {brandName}
          </Link>
          <div className="flex items-center gap-4 text-xs text-gray-400">
            <Link href="/contact" className="hover:text-white transition">
              Contact
            </Link>
            <Link href="/terms" className="hover:text-white transition">
              Terms of Service
            </Link>
            <Link
              href="/client?tab=settings"
              className="text-violet-300 hover:text-white transition"
            >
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
            Applies to the {brandName} web application, client portal, inquiry forms,
            product orders, and notifications.
          </p>
        </header>

        <LegalDocumentBody text={bodyText} />
      </div>
    </main>
  );
}
