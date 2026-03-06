import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  sendSupportTicketEmail,
  sendSupportConfirmationEmail,
} from "@/lib/email/send";

const ALLOWED_CATEGORIES = [
  "getting-started",
  "billing",
  "device",
  "bug",
  "feature",
  "data-loss",
  "other",
] as const;

const CATEGORY_LABELS: Record<string, string> = {
  "getting-started": "Getting Started",
  billing: "Billing & Subscriptions",
  device: "Device / Activation",
  bug: "Bug Report",
  feature: "Feature Request",
  "data-loss": "Data / Library Issue",
  other: "Other",
};

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`support:${ip}`, AUTH_RATE_LIMITS.support);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        {
          status: 429,
          headers: {
            "Retry-After": String(
              Math.ceil((rl.resetAt - Date.now()) / 1000)
            ),
          },
        }
      );
    }

    const { name, email, category, subject, message, turnstileToken } =
      await req.json();

    // Verify Turnstile CAPTCHA
    const captcha = await verifyTurnstileToken(turnstileToken, ip);
    if (!captcha.success) {
      return NextResponse.json({ error: captcha.error }, { status: 400 });
    }

    // Validate fields
    if (!name || typeof name !== "string" || name.trim().length === 0 || name.length > 100) {
      return NextResponse.json({ error: "Name is required (max 100 characters)" }, { status: 400 });
    }

    if (!email || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return NextResponse.json({ error: "Valid email is required" }, { status: 400 });
    }

    if (!category || !ALLOWED_CATEGORIES.includes(category as (typeof ALLOWED_CATEGORIES)[number])) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 });
    }

    if (!subject || typeof subject !== "string" || subject.trim().length === 0 || subject.length > 120) {
      return NextResponse.json({ error: "Subject is required (max 120 characters)" }, { status: 400 });
    }

    if (!message || typeof message !== "string" || message.trim().length === 0 || message.length > 4000) {
      return NextResponse.json({ error: "Message is required (max 4000 characters)" }, { status: 400 });
    }

    const ticketId = randomUUID();
    const categoryLabel = CATEGORY_LABELS[category] ?? category;

    // Send both emails concurrently — await to ensure queued before response
    await Promise.allSettled([
      sendSupportTicketEmail({
        name: name.trim(),
        email: email.trim().toLowerCase(),
        category: categoryLabel,
        subject: subject.trim(),
        message: message.trim(),
        ticketId,
      }),
      sendSupportConfirmationEmail(email.trim().toLowerCase(), {
        name: name.trim(),
        ticketId,
        category: categoryLabel,
        subject: subject.trim(),
      }),
    ]).catch(() => {});

    return NextResponse.json({ ok: true, ticketId });
  } catch (err) {
    console.error("Support ticket error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
