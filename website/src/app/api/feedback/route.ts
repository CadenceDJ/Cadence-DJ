import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { resend, EMAIL_FROM } from "@/lib/email";
import { rateLimit, setRateLimitHeaders } from "@/lib/rate-limit";
import { withCors, handlePreflight } from "@/lib/cors";

const FEEDBACK_RATE_LIMIT = { max: 10, windowSec: 60 } as const;

const VALID_CATEGORIES = ["bug", "feature", "design", "crash", "other"] as const;

const CATEGORY_LABELS: Record<string, string> = {
  bug: "Bug Report",
  feature: "Feature Request",
  design: "Design Feedback",
  crash: "Crash Report",
  other: "Other",
};

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const rl = await rateLimit(`feedback:${session.userId}`, FEEDBACK_RATE_LIMIT);
    if (!rl.success) {
      const res = NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
      setRateLimitHeaders(res, rl, FEEDBACK_RATE_LIMIT);
      return withCors(res, req);
    }

    // Enforce max body size (5MB — 3 screenshots × 1.5MB + metadata)
    const contentLength = parseInt(req.headers.get("content-length") || "0", 10);
    if (contentLength > 5 * 1024 * 1024) {
      return withCors(NextResponse.json({ error: "Request body too large" }, { status: 413 }), req);
    }

    const body = await req.json();
    const {
      category, message, appVersion, platform,
      osVersion, arch, locale, libraryTrackCount, librarySource,
      screenshots: rawScreenshots,
    } = body as {
      category: string;
      message: string;
      appVersion?: string;
      platform?: string;
      osVersion?: string;
      arch?: string;
      locale?: string;
      libraryTrackCount?: number;
      librarySource?: string;
      screenshots?: { name: string; dataUrl: string }[];
    };

    if (!category || !VALID_CATEGORIES.includes(category as any)) {
      return withCors(NextResponse.json({ error: "Invalid category" }, { status: 400 }), req);
    }
    if (!message || typeof message !== "string" || message.trim().length === 0) {
      return withCors(NextResponse.json({ error: "Message is required" }, { status: 400 }), req);
    }
    if (message.length > 2000) {
      return withCors(NextResponse.json({ error: "Message too long" }, { status: 400 }), req);
    }

    const label = CATEGORY_LABELS[category] ?? category;
    const ver = appVersion ? ` (v${appVersion})` : "";
    const plat = platform ? ` on ${platform}` : "";

    // Crash reports get a distinct subject line
    const subject = category === "crash"
      ? `[Crash Report]${appVersion ? ` v${appVersion}` : ""}`
      : `[Beta Feedback] ${label}${ver}`;

    // Build optional system info section
    const systemInfoPairs: [string, string | number | undefined][] = [
      ["OS Version", osVersion],
      ["Architecture", arch],
      ["Locale", locale],
      ["Library Tracks", libraryTrackCount],
      ["Library Source", librarySource],
      ["Platform", platform],
      ["App Version", appVersion],
    ];
    const systemInfoRows = systemInfoPairs
      .filter(([, v]) => v !== undefined && v !== null && v !== "")
      .map(([k, v]) => `<tr><td style="color:#999;padding:2px 8px 2px 0;font-size:11px;">${k}</td><td style="font-size:11px;padding:2px 0;">${v}</td></tr>`)
      .join("");
    const systemInfoHtml = systemInfoRows
      ? `<table style="margin-top:12px;border-top:1px solid #eee;padding-top:8px;">${systemInfoRows}</table>`
      : "";

    // Process screenshot attachments (max 3, max 1.5MB each after base64 decode)
    const MAX_ATTACHMENT_BYTES = 1.5 * 1024 * 1024;
    const MAX_ATTACHMENTS = 3;
    const attachments: { filename: string; content: Buffer }[] = [];
    if (Array.isArray(rawScreenshots)) {
      for (const ss of rawScreenshots.slice(0, MAX_ATTACHMENTS)) {
        if (!ss.dataUrl || typeof ss.dataUrl !== "string") continue;
        const match = ss.dataUrl.match(/^data:image\/(png|jpe?g|gif|webp);base64,(.+)$/);
        if (!match) continue;
        const buf = Buffer.from(match[2], "base64");
        if (buf.length > MAX_ATTACHMENT_BYTES) continue; // skip oversized
        const ext = match[1] === "jpeg" ? "jpg" : match[1];
        const safeName = (ss.name || `screenshot.${ext}`).replace(/[^a-zA-Z0-9._-]/g, "_");
        attachments.push({ filename: safeName, content: buf });
      }
    }

    const attachmentNote = attachments.length > 0
      ? `<p style="margin: 12px 0 0; font-size: 12px; color: #666;">${attachments.length} screenshot${attachments.length > 1 ? "s" : ""} attached</p>`
      : "";

    const emailResult = await resend.emails.send({
      from: EMAIL_FROM,
      to: "hello@cadencedj.com",
      replyTo: session.email,
      subject,
      html: `
        <div style="font-family: -apple-system, sans-serif; max-width: 560px;">
          <p style="color: #666; font-size: 12px; margin: 0 0 16px;">
            From <strong>${session.email}</strong>${plat}${ver}
          </p>
          <div style="background: #f8f8f8; border-radius: 8px; padding: 16px; margin-bottom: 16px;">
            <p style="margin: 0 0 4px; font-size: 11px; color: #999; text-transform: uppercase; letter-spacing: 0.5px;">${label}</p>
            <p style="margin: 0; font-size: 14px; line-height: 1.6; white-space: pre-wrap;">${message.trim().replace(/</g, "&lt;").replace(/>/g, "&gt;")}</p>
            ${systemInfoHtml}
          </div>
          ${attachmentNote}
          <p style="color: #999; font-size: 11px; margin: 0;">
            Reply directly to respond to ${session.email}
          </p>
        </div>
      `,
      ...(attachments.length > 0 ? { attachments } : {}),
    });

    if (emailResult.error) {
      console.error("Feedback email failed:", emailResult.error);
      return withCors(
        NextResponse.json({ error: "Failed to send email. Please try again." }, { status: 502 }),
        req
      );
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Feedback endpoint error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return withCors(
      NextResponse.json({ error: `Server error: ${message}` }, { status: 500 }),
      req
    );
  }
}
