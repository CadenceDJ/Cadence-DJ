/**
 * GET /api/auth/desktop-oauth-callback
 *
 * After OAuth sign-in completes via NextAuth, the user is redirected here
 * (via callbackUrl). This endpoint reads the NextAuth session, issues
 * desktop JWT tokens (access + refresh), and redirects to the desktop
 * deep link (cadence://auth/callback).
 *
 * Query params:
 *   dev=1  — use localhost callback instead of cadence:// deep link
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/nextauth";
import { db } from "@/lib/db";
import { users, refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "@/lib/auth/jwt";

const REFRESH_TOKEN_TTL_DAYS = 14;

export async function GET(req: NextRequest) {
  try {
    // Get the NextAuth session (user authenticated via OAuth)
    const session = await auth();

    if (!session?.user?.id || !session?.user?.email) {
      // No session — OAuth failed or user not authenticated
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("error", "oauth_failed");
      loginUrl.searchParams.set("client", "cadence-desktop");
      return NextResponse.redirect(loginUrl);
    }

    const userId = session.user.id;
    const email = session.user.email;

    // Fetch full user record for avatar
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("error", "user_not_found");
      loginUrl.searchParams.set("client", "cadence-desktop");
      return NextResponse.redirect(loginUrl);
    }

    // Issue desktop tokens
    const accessToken = await signAccessToken({ sub: userId, email });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await db.insert(refreshTokens).values({
      id: randomUUID(),
      userId,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    // Read desktop OAuth context from cookie (more reliable than callbackUrl query params
    // which NextAuth can drop during Apple's response_mode=form_post flow)
    let isDevMode = req.nextUrl.searchParams.get("dev") === "1";
    let stateParam = req.nextUrl.searchParams.get("state");

    const desktopCookie = req.cookies.get("cadence_desktop_oauth")?.value;
    if (desktopCookie) {
      try {
        const parsed = JSON.parse(decodeURIComponent(desktopCookie));
        if (parsed.dev) isDevMode = true;
        if (parsed.state) stateParam = parsed.state;
      } catch { /* ignore malformed cookie */ }
    }

    const callbackUrl = new URL(
      isDevMode ? "http://127.0.0.1:8429/auth/callback" : "cadence://auth/callback"
    );
    callbackUrl.searchParams.set("access_token", accessToken);
    callbackUrl.searchParams.set("refresh_token", refreshToken);
    callbackUrl.searchParams.set("expires_in", "3600");
    callbackUrl.searchParams.set("user_id", userId);
    callbackUrl.searchParams.set("user_name", user.name || "Cadence User");
    if (user.avatarUrl) callbackUrl.searchParams.set("user_avatar", user.avatarUrl);
    if (stateParam) callbackUrl.searchParams.set("state", stateParam);

    // For production deep links, redirect directly
    // For dev mode, redirect to the localhost callback
    const response = NextResponse.redirect(callbackUrl.toString());
    // Clear the desktop OAuth cookie
    if (desktopCookie) {
      response.cookies.set("cadence_desktop_oauth", "", { path: "/", maxAge: 0 });
    }
    return response;
  } catch (err) {
    console.error("Desktop OAuth callback error:", err);
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("error", "oauth_error");
    loginUrl.searchParams.set("client", "cadence-desktop");
    return NextResponse.redirect(loginUrl);
  }
}
