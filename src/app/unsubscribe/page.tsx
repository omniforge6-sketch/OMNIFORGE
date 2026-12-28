"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, Loader2, MailX } from "lucide-react";
import { Button } from "@/components/ui/Button";

function UnsubscribeContent() {
  const searchParams = useSearchParams();
  const token = (searchParams.get("token") || "").trim();

  const [checking, setChecking] = useState(true);
  const [valid, setValid] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState("");
  const [optedOut, setOptedOut] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) {
      setChecking(false);
      setValid(false);
      return;
    }
    let cancelled = false;
    fetch(`/api/public/unsubscribe?token=${encodeURIComponent(token)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.valid) {
          setValid(false);
          setError(json.error || "Invalid unsubscribe token.");
        } else {
          setValid(true);
          setMaskedEmail(String(json.maskedEmail || ""));
          setOptedOut(Boolean(json.optedOut));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setValid(false);
          setError("Unable to verify unsubscribe link.");
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function handleToggle(nextOptOut: boolean) {
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/public/unsubscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, optedOut: nextOptOut }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Unable to update preference.");
      setOptedOut(Boolean(json.optedOut));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="min-h-[100dvh] bg-[var(--of-canvas,#0B0C10)] text-gray-200 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-white/[0.08] bg-[#11131A] p-6 sm:p-8 space-y-5 text-center shadow-2xl">
        <div className="mx-auto w-12 h-12 rounded-2xl border border-violet-500/35 bg-violet-500/10 flex items-center justify-center text-violet-300">
          {optedOut ? (
            <CheckCircle2 className="w-6 h-6 text-emerald-400" aria-hidden="true" />
          ) : (
            <MailX className="w-6 h-6" aria-hidden="true" />
          )}
        </div>

        <h1 className="font-display text-2xl font-bold text-white">
          Email Preferences
        </h1>

        {checking ? (
          <div className="py-4 flex flex-col items-center gap-2 text-xs text-gray-400">
            <Loader2 className="w-5 h-5 animate-spin text-violet-400" aria-hidden="true" />
            <span>Verifying unsubscribe link...</span>
          </div>
        ) : !valid ? (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-gray-400">
              {error ||
                "Open the unsubscribe link inside an OMNIFORGE announcement email, or sign in to your Client Portal Settings to manage preferences."}
            </p>
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Link href="/client?tab=settings">
                <Button variant="primary" size="sm">
                  Open Client Settings
                </Button>
              </Link>
              <Link href="/">
                <Button variant="secondary" size="sm">
                  Return Home
                </Button>
              </Link>
            </div>
          </div>
        ) : optedOut ? (
          <div className="space-y-3">
            <p className="text-xs sm:text-sm text-emerald-200">
              <strong className="text-white">{maskedEmail}</strong> has been unsubscribed from
              OMNIFORGE promotional service announcements. You will still receive essential
              account OTPs and active project delivery notices.
            </p>
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <div className="flex flex-wrap justify-center gap-2 pt-2">
              <Button
                variant="secondary"
                size="sm"
                loading={submitting}
                onClick={() => handleToggle(false)}
              >
                Re-subscribe to Announcements
              </Button>
              <Link href="/">
                <Button variant="primary" size="sm">
                  Back to OMNIFORGE
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-gray-300">
              Confirm whether you want to stop receiving promotional service launch
              announcements for <strong className="text-white">{maskedEmail}</strong>.
            </p>
            {error && <p className="text-xs text-rose-300">{error}</p>}
            <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
              <Button
                variant="primary"
                size="md"
                loading={submitting}
                onClick={() => handleToggle(true)}
              >
                Confirm Unsubscribe
              </Button>
              <Link href="/">
                <Button variant="secondary" size="md">
                  Keep Subscribed
                </Button>
              </Link>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-white/[0.06] flex justify-center">
          <Link
            href="/privacy"
            className="inline-flex items-center gap-1.5 text-[11px] text-gray-400 hover:text-white transition"
          >
            <ArrowLeft className="w-3 h-3" aria-hidden="true" />
            View Privacy Policy
          </Link>
        </div>
      </div>
    </main>
  );
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={null}>
      <UnsubscribeContent />
    </Suspense>
  );
}
