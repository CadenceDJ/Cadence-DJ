import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";

/** Proxy an external image URL to bypass CORS (for Google profile pics). */
export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = req.nextUrl.searchParams.get("url");
  if (!url) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  // Only allow Google profile image domains
  try {
    const parsed = new URL(url);
    if (
      parsed.hostname !== "googleusercontent.com" &&
      !parsed.hostname.endsWith(".googleusercontent.com")
    ) {
      return NextResponse.json({ error: "Unsupported domain" }, { status: 400 });
    }
    // Reject credentials in URL (SSRF bypass vector)
    if (parsed.username || parsed.password) {
      return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "Invalid URL" }, { status: 400 });
  }

  try {
    const res = await fetch(url);
    if (!res.ok) {
      return NextResponse.json({ error: "Fetch failed" }, { status: 502 });
    }
    const blob = await res.blob();
    return new NextResponse(blob, {
      headers: {
        "Content-Type": res.headers.get("Content-Type") || "image/jpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch {
    return NextResponse.json({ error: "Proxy error" }, { status: 502 });
  }
}
