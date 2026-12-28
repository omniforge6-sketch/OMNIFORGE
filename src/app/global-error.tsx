"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: unknown;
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
        source: "global_boundary",
        name: errObj?.name || "GlobalError",
        message: errObj?.message || "Critical application error",
        route,
        ...(digest ? { digest } : {}),
      }),
    }).catch(() => {});
  }, [error]);

  const message =
    process.env.NODE_ENV === "development" && error instanceof Error && error.message
      ? error.message
      : "An unexpected application error occurred. Please reload to continue.";

  return (
    <html lang="en" className="dark">
      <body className="min-h-[100dvh] bg-[#0B0C10] text-gray-100 flex flex-col items-center justify-center px-5 text-center gap-4">
        <h2 className="text-xl font-bold text-white">Application Error</h2>
        <p className="max-w-md text-sm text-gray-400">{message}</p>
        <button
          type="button"
          onClick={() => reset()}
          className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-sm font-semibold text-white cursor-pointer"
        >
          Reload View
        </button>
      </body>
    </html>
  );
}
