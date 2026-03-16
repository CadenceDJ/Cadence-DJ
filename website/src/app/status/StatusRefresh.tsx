"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const REFRESH_INTERVAL = 30_000; // 30 seconds

export default function StatusRefresh() {
  const router = useRouter();
  const [secondsAgo, setSecondsAgo] = useState(0);

  useEffect(() => {
    const ticker = setInterval(() => {
      setSecondsAgo((prev) => prev + 1);
    }, 1000);

    const refresher = setInterval(() => {
      if (!document.hidden) {
        setSecondsAgo(0);
        router.refresh();
      }
    }, REFRESH_INTERVAL);

    return () => {
      clearInterval(ticker);
      clearInterval(refresher);
    };
  }, [router]);

  return (
    <p className="text-center text-xs text-text-3 tabular-nums">
      Auto-refreshes every 30s
      {secondsAgo > 0 && (
        <> &middot; checked {secondsAgo}s ago</>
      )}
    </p>
  );
}
