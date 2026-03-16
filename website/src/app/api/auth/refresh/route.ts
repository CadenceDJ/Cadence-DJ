/**
 * POST /api/auth/refresh
 *
 * Exchange a refresh token for a new access token.
 * Body: { refreshToken }
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, refreshTokens } from "@/lib/db/schema";
import { eq, and, gt } from "drizzle-orm";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "@/lib/auth/jwt";
import { randomUUID } from "crypto";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rl = rateLimit(`refresh:${ip}`, AUTH_RATE_LIMITS.refresh);
    if (!rl.success) {
      return NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } }
      );
    }

    const { refreshToken } = await req.json();

    if (!refreshToken) {
      return NextResponse.json({ error: "Refresh token is required" }, { status: 400 });
    }

    const tokenHash = hashRefreshToken(refreshToken);

    // Find valid (non-expired) refresh token
    const [storedToken] = await db
      .select()
      .from(refreshTokens)
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          gt(refreshTokens.expiresAt, new Date())
        )
      )
      .limit(1);

    if (!storedToken) {
      return NextResponse.json({ error: "Invalid or expired refresh token" }, { status: 401 });
    }

    // Get user
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, storedToken.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 401 });
    }

    // Rotate refresh token atomically: delete old, issue new
    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);
    const now = new Date();
    const REFRESH_TOKEN_TTL_DAYS = 14;
    const newExpiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await db.transaction(async (tx) => {
      await tx.delete(refreshTokens).where(eq(refreshTokens.id, storedToken.id));
      await tx.insert(refreshTokens).values({
        id: randomUUID(),
        userId: user.id,
        tokenHash: newTokenHash,
        expiresAt: newExpiresAt,
        createdAt: now,
      });
    });

    // Issue new access token
    const accessToken = await signAccessToken({ sub: user.id, email: user.email });

    return withCors(NextResponse.json({
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn: 3600,
      user: { id: user.id, name: user.name, email: user.email },
    }), req);
  } catch (err) {
    console.error("Token refresh error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
