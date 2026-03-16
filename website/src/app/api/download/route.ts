import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { siteConfig } from "@/lib/site-config";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { downloads } from "@/lib/db/schema";
import { getClientIp } from "@/lib/rate-limit";
import { eq, and, gt } from "drizzle-orm";

/**
 * Download redirect — serves the correct DMG based on the visitor's CPU.
 * DOWNLOAD_DMG_URL = Apple Silicon (aarch64) build
 * DOWNLOAD_DMG_URL_INTEL = Intel (x86_64) build
 * Auto-detects architecture from User-Agent.
 */
const DOWNLOAD_URL_ARM = process.env.DOWNLOAD_DMG_URL;
const DOWNLOAD_URL_INTEL = process.env.DOWNLOAD_DMG_URL_INTEL;
const DEDUP_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

function pickDownloadUrl(ua: string): string | undefined {
  // Intel Macs report "Intel" in their UA. Apple Silicon Macs don't.
  if (/Intel/.test(ua) && DOWNLOAD_URL_INTEL) return DOWNLOAD_URL_INTEL;
  return DOWNLOAD_URL_ARM;
}

export async function GET(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  const downloadUrl = pickDownloadUrl(ua);

  if (!downloadUrl) {
    return NextResponse.json(
      { error: "Download is temporarily unavailable. Please try again later." },
      { status: 503 }
    );
  }

  const isIntel = downloadUrl === DOWNLOAD_URL_INTEL;

  // Track download if user is authenticated (best-effort, don't block redirect)
  try {
    const session = await getSession(req);
    if (session) {
      const cutoff = new Date(Date.now() - DEDUP_WINDOW_MS);
      const [recent] = await db
        .select({ id: downloads.id })
        .from(downloads)
        .where(
          and(
            eq(downloads.userId, session.userId),
            eq(downloads.version, siteConfig.appVersion),
            gt(downloads.downloadedAt, cutoff),
          )
        )
        .limit(1);

      if (!recent) {
        const platform = /Mac/i.test(ua) ? "macos" : /Win/i.test(ua) ? "windows" : /Linux/i.test(ua) ? "linux" : "unknown";
        await db.insert(downloads).values({
          id: nanoid(),
          userId: session.userId,
          version: siteConfig.appVersion,
          platform,
          userAgent: ua.slice(0, 512),
          ipAddress: getClientIp(req),
          downloadedAt: new Date(),
        });
      }
    }
  } catch {
    // Non-critical — don't block the download
  }

  return NextResponse.redirect(downloadUrl, {
    status: 302,
    headers: {
      "X-Cadence-Version": siteConfig.appVersion,
      "X-Cadence-Arch": isIntel ? "x64" : "arm64",
      "Cache-Control": "no-cache",
    },
  });
}
