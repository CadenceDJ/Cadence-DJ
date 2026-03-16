"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function Error({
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
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center px-4">
      <h2 className="text-2xl font-bold mb-4">Something went wrong</h2>
      <p className="text-gray-400 mb-6 max-w-md">
        An unexpected error occurred. Please try again, or contact support if the
        problem persists.
      </p>
      <button
        onClick={reset}
        className="rounded-full px-6 py-2.5 text-sm font-semibold bg-gradient-to-r from-[#E8A93E] via-[#D85C74] via-[#C47AAC] to-[#6656B2] text-white hover:opacity-90 transition-opacity"
      >
        Try Again
      </button>
    </div>
  );
}
