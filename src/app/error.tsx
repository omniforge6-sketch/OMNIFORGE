"use client";

import { useEffect } from "react";
import Link from "next/link";
import { RefreshCw, ShieldAlert } from "lucide-react";

export default function RouteError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    const errObj = error instanceof Error ? error : null;
    const digest =
      error && typeof error === "object" && "digest" in error
        ? String((error as { digest?: unknown }).digest || "")
        : "";
    const route =
      typeof window !== "undefined" ? window.location.pathname : "/";

    fetch("/api/telemetry/error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({
        source: "route_boundary",
        name: errObj?.name || "RouteError",
        message: errObj?.message || "Unexpected route error",
        route,
        ...(digest ? { digest } : {}),
      }),
    }).catch(() => {});
  }, [error]);

  const message =
    process.env.NODE_ENV === "development" && error instanceof Error && error.message
      ? error.message
      : "A temporary error occurred while loading this page. Our error log has captured the event.";

  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 flex flex-col items-center justify-center px-5 text-center gap-4">
      <ShieldAlert className="w-10 h-10 text-violet-400" aria-hidden="true" />
      <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
        Something went wrong loading this view
      </h2>
      <p className="max-w-md text-sm text-gray-400">{message}</p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => (retry ? retry() : reset())}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" aria-hidden="true" />
          Try Again
        </button>
        <Link
          href="/"
          className="px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs sm:text-sm font-medium text-gray-200 transition"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}
