/**
 * POST /api/auth/desktop-callback
 *
 * After the user signs in on the website, this endpoint issues a JWT
 * access token + refresh token and redirects to cadence://auth/callback
 * so the desktop app can complete authentication.
 *
 * Body: { email, password }
 * Response: 302 redirect to cadence://auth/callback?access_token=...&refresh_token=...
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "@/lib/auth/jwt";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";

const REFRESH_TOKEN_TTL_DAYS = 14;

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`login:${ip}`, AUTH_RATE_LIMITS.login);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many login attempts. Please try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { email, password, turnstileToken, dev } = await req.json();

    // Verify Turnstile CAPTCHA
    const captcha = await verifyTurnstileToken(turnstileToken, ip);
    if (!captcha.success) {
      return NextResponse.json({ error: captcha.error }, { status: 400 });
    }

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
    }

    const emailNorm = (email as string).toLowerCase().trim();

    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.email, emailNorm))
      .limit(1);

    // Timing-safe: always run bcrypt to prevent user enumeration via response time
    const DUMMY_HASH = "$2a$12$000000000000000000000uGGl.LM5UmSYolIC7jzwDKb2bHNa3Wsa";
    const hashToCheck = user?.passwordHash || DUMMY_HASH;
    const valid = await bcrypt.compare(password, hashToCheck);
    if (!valid || !user?.passwordHash) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    // NOTE: email verification check disabled to conserve Resend quota.
    // Re-enable when email volume justifies the cost:
    // if (!user.emailVerified) {
    //   return NextResponse.json(
    //     { error: "Please verify your email before signing in." },
    //     { status: 403 },
    //   );
    // }

    // Issue tokens
    const accessToken = await signAccessToken({ sub: user.id, email: user.email });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);

    // Store refresh token
    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await db.insert(refreshTokens).values({
      id: randomUUID(),
      userId: user.id,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    // Build callback URL — localhost in dev mode, deep link in production
    const callbackUrl = new URL(
      dev ? "http://127.0.0.1:8429/auth/callback" : "cadence://auth/callback"
    );
    callbackUrl.searchParams.set("access_token", accessToken);
    callbackUrl.searchParams.set("refresh_token", refreshToken);
    callbackUrl.searchParams.set("expires_in", "3600");
    callbackUrl.searchParams.set("user_id", user.id);
    callbackUrl.searchParams.set("user_name", user.name || "Cadence User");
    if (user.avatarUrl) callbackUrl.searchParams.set("user_avatar", user.avatarUrl);

    return NextResponse.json({
      ok: true,
      redirectUrl: callbackUrl.toString(),
      expiresIn: 3600,
      user: { id: user.id, name: user.name, email: user.email, avatarUrl: user.avatarUrl },
    });
  } catch (err) {
    console.error("Desktop callback error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
