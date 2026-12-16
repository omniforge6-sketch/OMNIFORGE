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
    console.error("Root layout error boundary triggered:", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "A critical application error occurred.";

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
