import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, MessageSquare, Phone } from "lucide-react";
import { ContactCopyButton } from "@/components/ContactCopyButton";
import { SocialIcon } from "@/components/SocialIcon";
import { getPublicShowcaseData } from "@/lib/firestore-data";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact — OMNIFORGE",
  description:
    "Contact OMNIFORGE support for Web Development, IoT projects, Photos & Video Editing, Room Decoration, or product order help.",
};

export default async function ContactPage() {
  const data = await getPublicShowcaseData();
  const brandName = data.settings.brandName || "OMNIFORGE";
  const supportEmail =
    data.settings.contactEmail?.trim() || "omniforgesupport@gmail.com";
  const supportPhone = data.settings.contactPhone?.trim() || "";
  const contactNote =
    data.settings.contactNote?.trim() ||
    "Reach out anytime for project support, service questions, or orders.";
  const socials = (data.settings.socialLinks || []).filter(
    (s) => s.active !== false && s.url && !s.isPlaceholder
  );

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
            <Link href="/privacy" className="hover:text-white transition">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-white transition">
              Terms
            </Link>
          </div>
        </div>

        <header className="space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-violet-300">
            <Mail className="w-3.5 h-3.5" aria-hidden="true" />
            Support &amp; Contact
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-white tracking-tight">
            Contact {brandName}
          </h1>
          <p className="text-xs sm:text-sm text-gray-300 leading-relaxed max-w-xl">
            {contactNote}
          </p>
        </header>

        <section className="rounded-2xl border border-white/[0.08] bg-[#11131A] p-5 sm:p-7 space-y-5">
          {/* Support Email */}
          <div className="rounded-xl border border-violet-500/30 bg-[#0B0C10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/40 flex items-center justify-center text-violet-300 shrink-0">
                <Mail className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                  Official Support Email
                </p>
                <a
                  href={`mailto:${supportEmail}`}
                  className="text-sm sm:text-base font-semibold text-white hover:text-violet-300 break-all transition"
                >
                  {supportEmail}
                </a>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <ContactCopyButton value={supportEmail} label="Copy Email" />
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 py-1.5 text-xs font-semibold text-white transition"
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                Email Us
              </a>
            </div>
          </div>

          {/* Optional Support Phone / WhatsApp */}
          {supportPhone && (
            <div className="rounded-xl border border-white/10 bg-[#0B0C10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-300 shrink-0">
                  <Phone className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                    Phone / WhatsApp
                  </p>
                  <a
                    href={`tel:${supportPhone.replace(/[^\d+]/g, "")}`}
                    className="text-sm sm:text-base font-semibold text-white hover:text-emerald-300 transition"
                  >
                    {supportPhone}
                  </a>
                </div>
              </div>
              <ContactCopyButton value={supportPhone} label="Copy Number" />
            </div>
          )}

          {/* Direct Client Portal / Request Shortcut */}
          <div className="rounded-xl border border-white/[0.06] bg-[#0B0C10] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300 shrink-0">
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">
                  Track an Existing Project
                </p>
                <p className="text-xs text-gray-400 mt-0.5">
                  Sign in to message our team directly and check verified deliverables.
                </p>
              </div>
            </div>
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-lg border border-white/15 bg-white/[0.05] hover:bg-white/[0.1] px-3.5 py-2 text-xs font-semibold text-white transition shrink-0"
            >
              Open Client Portal
            </Link>
          </div>

          {socials.length > 0 && (
            <div className="pt-3 border-t border-white/[0.08] space-y-2.5">
              <p className="text-[11px] font-mono uppercase tracking-wider text-gray-400">
                Official Channels
              </p>
              <div className="flex flex-wrap gap-2">
                {socials.map((social) => (
                  <a
                    key={social.id}
                    href={social.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0C10] hover:border-violet-500/45 px-3 py-1.5 text-xs font-medium text-gray-200 hover:text-white transition"
                  >
                    <SocialIcon
                      platform={social.platform}
                      customIconUrl={social.customIconUrl}
                      alt=""
                      className="w-3.5 h-3.5 text-violet-400"
                    />
                    {social.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
