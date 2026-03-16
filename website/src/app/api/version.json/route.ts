import { NextResponse } from "next/server";
import { siteConfig } from "@/lib/site-config";

/** Public endpoint for the desktop app update checker. */
export async function GET() {
  return NextResponse.json(
    {
      version: siteConfig.appVersion,
      minVersion: siteConfig.minAppVersion,
      url: `${siteConfig.url}/download`,
      notes: "",
    },
    {
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=3600",
      },
    },
  );
}
