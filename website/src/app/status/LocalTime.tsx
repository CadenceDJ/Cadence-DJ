"use client";

import { useEffect, useState } from "react";

export default function LocalTime({ iso }: { iso: string }) {
  const [formatted, setFormatted] = useState<string | null>(null);

  useEffect(() => {
    setFormatted(
      new Date(iso).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
      })
    );
  }, [iso]);

  return (
    <p className="text-xs text-text-3 mt-0.5">
      Last checked: {formatted ?? new Date(iso).toUTCString()}
    </p>
  );
}
