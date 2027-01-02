import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, FileText } from "lucide-react";
import { LegalDocumentBody } from "@/components/LegalDocumentBody";
import { getPublicShowcaseData } from "@/lib/firestore-data";
import { DEFAULT_TERMS_OF_SERVICE_TEXT } from "@/lib/legal-defaults";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms of Service — OMNIFORGE",
  description:
    "Terms governing use of the OMNIFORGE service catalog, quote requests, direct buy orders, project portals, and uploaded assets.",
};

export default async function TermsOfServicePage() {
  const data = await getPublicShowcaseData();
  const brandName = data.settings.brandName || "OMNIFORGE";
  const bodyText =
    data.settings.termsOfServiceText?.trim() || DEFAULT_TERMS_OF_SERVICE_TEXT;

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
            <Link href="/privacy" className="text-violet-300 hover:text-white transition">
              Privacy Policy
            </Link>
          </div>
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
            {brandName} Multi-Service Studio Platform
          </p>
        </header>

        <LegalDocumentBody text={bodyText} />
      </div>
    </main>
  );
}
