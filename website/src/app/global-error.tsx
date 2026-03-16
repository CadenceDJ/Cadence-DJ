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
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#07070d",
          color: "#ffffff",
          fontFamily:
            "'Plus Jakarta Sans', ui-sans-serif, system-ui, -apple-system, sans-serif",
        }}
      >
        <h1 style={{ fontSize: "1.5rem", fontWeight: 700, marginBottom: "1rem" }}>
          Something went wrong
        </h1>
        <p style={{ color: "#9ca3af", marginBottom: "1.5rem" }}>
          An unexpected error occurred.
        </p>
        <button
          onClick={reset}
          style={{
            border: "none",
            borderRadius: "9999px",
            padding: "0.625rem 1.5rem",
            fontSize: "0.875rem",
            fontWeight: 600,
            color: "#ffffff",
            background:
              "linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2)",
            cursor: "pointer",
          }}
        >
          Try Again
        </button>
      </body>
    </html>
  );
}
