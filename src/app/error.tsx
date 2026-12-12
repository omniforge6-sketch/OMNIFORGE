"use client";

import React from "react";
import Link from "next/link";
import { RefreshCw, ShieldAlert } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 flex flex-col items-center justify-center px-5 text-center gap-4">
      <ShieldAlert className="w-10 h-10 text-violet-400" />
      <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
        Something went wrong loading this view
      </h2>
      <p className="max-w-md text-sm text-gray-400">
        {error.message || "A temporary server error occurred."}
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-2">
        <button
          type="button"
          onClick={() => reset()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs sm:text-sm font-semibold text-white transition cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          Try Again
        </button>
        <Link
          href="/setup"
          className="px-5 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs sm:text-sm font-medium text-gray-200 transition"
        >
          Check Setup Status
        </Link>
      </div>
    </div>
  );
}
