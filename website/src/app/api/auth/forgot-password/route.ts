import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, passwordResetTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID, randomBytes } from "crypto";
import { hashToken } from "@/lib/auth/jwt";
import { sendPasswordResetEmail } from "@/lib/email/send";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`forgot:${ip}`, AUTH_RATE_LIMITS.forgotPassword);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { email, turnstileToken } = await req.json();

    // Verify Turnstile CAPTCHA
    const captcha = await verifyTurnstileToken(turnstileToken, ip);
    if (!captcha.success) {
      return NextResponse.json({ error: captcha.error }, { status: 400 });
    }

    if (!email || typeof email !== "string") {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    const emailNorm = email.toLowerCase().trim();

    // Always return ok to avoid revealing account existence
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.email, emailNorm))
      .limit(1);

    if (!user) {
      return NextResponse.json({ ok: true });
    }

    // Delete any existing reset tokens for this user
    await db
      .delete(passwordResetTokens)
      .where(eq(passwordResetTokens.userId, user.id));

    // Generate token
    const token = randomBytes(32).toString("base64url");
    const tokenHash = hashToken(token);

    await db.insert(passwordResetTokens).values({
      id: randomUUID(),
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
      createdAt: new Date(),
    });

    const resetUrl = `${APP_URL}/reset-password?token=${token}`;
    sendPasswordResetEmail(user.email, resetUrl).catch(() => {});

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Forgot password error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
