import { getSession, type AuthSession } from "@/lib/auth";
import { NextRequest, NextResponse } from "next/server";
import { rateLimit, getClientIp, AUTH_RATE_LIMITS, setRateLimitHeaders } from "@/lib/rate-limit";

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

export function isAdmin(session: AuthSession): boolean {
  return ADMIN_EMAILS.includes(session.email.toLowerCase());
}

/**
 * Guard for admin API routes.
 * Returns session if admin, or a 403/429 JSON response.
 */
export async function requireAdmin(
  req: NextRequest
): Promise<
  | { session: AuthSession; error: null }
  | { session: null; error: NextResponse }
> {
  const session = await getSession(req);
  if (!session || !isAdmin(session)) {
    return {
      session: null,
      error: NextResponse.json({ error: "forbidden" }, { status: 403 }),
    };
  }

  // Rate limit admin requests per IP
  const ip = getClientIp(req);
  const rl = rateLimit(`admin:${ip}`, AUTH_RATE_LIMITS.admin);
  if (!rl.success) {
    const res = NextResponse.json(
      { error: "Too many requests" },
      { status: 429 },
    );
    setRateLimitHeaders(res, rl, AUTH_RATE_LIMITS.admin);
    return { session: null, error: res };
  }

  return { session, error: null };
}
