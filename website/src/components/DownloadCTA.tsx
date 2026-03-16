"use client";

import { useEffect, useState } from "react";
import Button from "@/components/Button";

type DetectedOS = "macos" | "windows" | "linux" | "unknown";
type DetectedArch = "arm64" | "intel" | "unknown";

const DOWNLOAD_URL = "https://cadencedj.com/api/download";

function detectOS(): DetectedOS {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent.toLowerCase();
  const platform = (navigator.platform || "").toLowerCase();

  if (platform.includes("mac") || ua.includes("macintosh")) return "macos";
  if (platform.includes("win") || ua.includes("windows")) return "windows";
  if (platform.includes("linux") || ua.includes("linux")) return "linux";
  return "unknown";
}

function detectArch(): DetectedArch {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent;
  // Intel Macs include "Intel" in the UA string
  if (/Intel/.test(ua)) return "intel";
  // Apple Silicon Macs don't say "Intel" — they say "Macintosh" without it
  if (/Mac/.test(ua)) return "arm64";
  return "unknown";
}

export default function DownloadCTA({ version }: { version: string }) {
  const [os, setOS] = useState<DetectedOS>("unknown");
  const [arch, setArch] = useState<DetectedArch>("unknown");

  useEffect(() => {
    setOS(detectOS());
    setArch(detectArch());
  }, []);

  const isMac = os === "macos" || os === "unknown";
  const chipLabel = arch === "intel" ? "Intel" : "Apple Silicon";

  return (
    <div className="mt-8 flex flex-col items-center gap-3">
      {isMac ? (
        <>
          <Button href={DOWNLOAD_URL} size="lg">
            {os === "macos" ? (
              <>
                <AppleIcon />
                Download for macOS
              </>
            ) : (
              "Download for macOS"
            )}
          </Button>
          <span className="text-xs text-text-3">
            v{version} &middot; {chipLabel} &middot; ~{arch === "intel" ? "10" : "9"} MB
          </span>
        </>
      ) : (
        <>
          <div className="rounded-xl border border-border-default bg-bg-elevated px-8 py-6 text-center">
            <p className="text-sm font-medium text-text-1">
              {os === "windows" ? "Windows" : "Linux"} version coming soon
            </p>
            <p className="mt-2 text-xs text-text-3">
              Cadence is currently available for macOS only.
              <br />
              Join the waitlist to be notified when{" "}
              {os === "windows" ? "Windows" : "Linux"} support launches.
            </p>
            <div className="mt-4 flex flex-col items-center gap-2">
              <Button href="/waitlist" size="md">
                Join the Waitlist
              </Button>
              <a
                href={DOWNLOAD_URL}
                className="text-xs text-text-3 underline hover:text-text-2 transition-colors"
              >
                Download macOS version anyway
              </a>
            </div>
          </div>
          <span className="text-xs text-text-3">
            macOS: v{version} &middot; Apple Silicon + Intel
          </span>
        </>
      )}
    </div>
  );
}

function AppleIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="currentColor"
      className="-ml-0.5"
      aria-hidden="true"
    >
      <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.8-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M13 3.5c.73-.83 1.94-1.46 2.94-1.5.13 1.17-.34 2.35-1.04 3.19-.69.85-1.83 1.51-2.95 1.42-.15-1.15.41-2.35 1.05-3.11z" />
    </svg>
  );
}
