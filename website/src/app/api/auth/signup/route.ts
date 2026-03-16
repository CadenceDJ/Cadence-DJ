import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, waitlistEntries } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { sendWelcomeEmail } from "@/lib/email/send";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`signup:${ip}`, AUTH_RATE_LIMITS.signup);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many signup attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { email, password, name, phone, marketingOptIn, turnstileToken } = await req.json();

    // Verify Turnstile CAPTCHA
    const captcha = await verifyTurnstileToken(turnstileToken, ip);
    if (!captcha.success) {
      return NextResponse.json({ error: captcha.error }, { status: 400 });
    }

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const emailNorm = (email as string).toLowerCase().trim();

    if (password.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
    }

    // Check if user already exists
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, emailNorm))
      .limit(1);

    if (existing) {
      // Don't reveal that account exists — return same shape as success
      // Always hash to prevent timing-based enumeration
      await bcrypt.hash(password, 12);
      return NextResponse.json({ ok: true }, { status: 201 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const id = randomUUID();

    // Wrap user creation + waitlist in a transaction
    await db.transaction(async (tx) => {
      await tx.insert(users).values({
        id,
        email: emailNorm,
        name: name || null,
        phone: phone ? String(phone).trim() : null,
        passwordHash,
        marketingOptIn: marketingOptIn === true,
        createdAt: new Date(),
      });

      // Auto-add to waitlist (ignore if already there)
      await tx
        .insert(waitlistEntries)
        .values({ id: randomUUID(), email: emailNorm, createdAt: new Date() })
        .onConflictDoNothing();
    });

    // Send welcome email (non-blocking)
    sendWelcomeEmail(emailNorm, name || undefined).catch(() => {});

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
