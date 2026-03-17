/**
 * GET /api/auth/desktop-oauth-callback
 *
 * After OAuth sign-in completes via NextAuth, the user is redirected here
 * (via callbackUrl). This endpoint reads the NextAuth session, issues a
 * one-time authorization code, and redirects to the desktop deep link
 * (cadence://auth/callback) with only the code. The desktop app then
 * exchanges the code for tokens via POST to this same endpoint.
 *
 * Query params:
 *   dev=1  — use localhost callback instead of cadence:// deep link
 */
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/nextauth";
import { db } from "@/lib/db";
import { users, refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID, randomBytes } from "crypto";
import {
  signAccessToken,
  generateRefreshToken,
  hashRefreshToken,
} from "@/lib/auth/jwt";

const REFRESH_TOKEN_TTL_DAYS = 14;

// ── One-time code store (60s TTL) ──────────────────────────
interface PendingCode {
  userId: string;
  email: string;
  userName: string;
  userAvatar: string | null;
  state: string | null;
  expiresAt: number;
}

const pendingCodes = new Map<string, PendingCode>();

function generateOneTimeCode(): string {
  return randomBytes(32).toString("hex");
}

function storePendingCode(code: string, data: Omit<PendingCode, "expiresAt">) {
  // Purge expired entries
  const now = Date.now();
  for (const [k, v] of pendingCodes) {
    if (v.expiresAt < now) pendingCodes.delete(k);
  }
  pendingCodes.set(code, { ...data, expiresAt: now + 60_000 });
}

function consumePendingCode(code: string): PendingCode | null {
  const entry = pendingCodes.get(code);
  if (!entry) return null;
  pendingCodes.delete(code);
  if (entry.expiresAt < Date.now()) return null;
  return entry;
}

export async function GET(req: NextRequest) {
  try {
    // Get the NextAuth session (user authenticated via OAuth)
    const session = await auth();

    if (!session?.user?.id || !session?.user?.email) {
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

    // Read desktop OAuth context from cookie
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

    // Issue one-time code instead of tokens
    const code = generateOneTimeCode();
    storePendingCode(code, {
      userId,
      email,
      userName: user.name || "Cadence User",
      userAvatar: user.avatarUrl,
      state: stateParam,
    });

    const callbackUrl = new URL(
      isDevMode ? "http://127.0.0.1:8429/auth/callback" : "cadence://auth/callback"
    );
    callbackUrl.searchParams.set("code", code);
    if (stateParam) callbackUrl.searchParams.set("state", stateParam);

    const response = NextResponse.redirect(callbackUrl.toString());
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

/**
 * POST /api/auth/desktop-oauth-callback
 *
 * Exchange the one-time code for access + refresh tokens.
 * Body: { code: string }
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { code } = body;

    if (!code || typeof code !== "string") {
      return NextResponse.json({ error: "Missing code" }, { status: 400 });
    }

    const pending = consumePendingCode(code);
    if (!pending) {
      return NextResponse.json({ error: "Invalid or expired code" }, { status: 400 });
    }

    // Issue desktop tokens
    const accessToken = await signAccessToken({ sub: pending.userId, email: pending.email });
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);

    const now = new Date();
    const expiresAt = new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    await db.insert(refreshTokens).values({
      id: randomUUID(),
      userId: pending.userId,
      tokenHash,
      expiresAt,
      createdAt: now,
    });

    return NextResponse.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: 3600,
      user_id: pending.userId,
      user_name: pending.userName,
      ...(pending.userAvatar ? { user_avatar: pending.userAvatar } : {}),
      ...(pending.state ? { state: pending.state } : {}),
    });
  } catch (err) {
    console.error("Desktop OAuth code exchange error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
