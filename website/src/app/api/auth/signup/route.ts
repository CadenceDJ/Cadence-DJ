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
      return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const id = randomUUID();

    await db.insert(users).values({
      id,
      email: emailNorm,
      name: name || null,
      phone: phone ? String(phone).trim() : null,
      passwordHash,
      marketingOptIn: marketingOptIn === true,
      createdAt: new Date(),
    });

    // Auto-add to waitlist (ignore if already there)
    await db
      .insert(waitlistEntries)
      .values({ id: randomUUID(), email: emailNorm, createdAt: new Date() })
      .onConflictDoNothing();

    // Send welcome email (non-blocking)
    sendWelcomeEmail(emailNorm, name || undefined).catch(() => {});

    // NOTE: email verification disabled to conserve Resend quota.
    // Re-enable when email volume justifies the cost:
    // const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
    // const rawToken = randomUUID();
    // const tokenHash = createHash("sha256").update(rawToken).digest("hex");
    // const now2 = new Date();
    // await db.insert(emailVerificationTokens).values({
    //   id: randomUUID(), userId: id, tokenHash,
    //   expiresAt: new Date(now2.getTime() + 24 * 60 * 60 * 1000), createdAt: now2,
    // });
    // const verifyUrl = `${APP_URL}/api/auth/verify-email?token=${rawToken}`;
    // await sendEmailVerificationEmail(emailNorm, verifyUrl);

    return NextResponse.json({ ok: true, userId: id }, { status: 201 });
  } catch (err) {
    console.error("Signup error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
