"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body className="antialiased min-h-screen flex flex-col items-center justify-center bg-[#07070d] text-white font-sans">
        <h1 className="text-2xl font-bold mb-4">Something went wrong</h1>
        <p className="text-gray-400 mb-6">An unexpected error occurred.</p>
        <button
          onClick={reset}
          className="rounded-full px-6 py-2.5 text-sm font-semibold bg-gradient-to-r from-[#E8A93E] via-[#D85C74] to-[#6656B2] text-white"
        >
          Try Again
        </button>
      </body>
    </html>
  );
}
