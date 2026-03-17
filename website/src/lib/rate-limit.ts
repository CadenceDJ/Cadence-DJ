/**
 * In-memory rate limiter for auth endpoints.
 *
 * Limitation: on Vercel serverless, each function instance has its own Map —
 * cold starts reset the store, so this only catches rapid-fire abuse within
 * a single warm instance. Acceptable for beta scale. For production scale,
 * replace with a persistent store (e.g. Turso rate_limit_entries table).
 */

type RateLimitEntry = { count: number; resetAt: number };

const store = new Map<string, RateLimitEntry>();

// Cleanup stale entries every 5 minutes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of store) {
      if (now > entry.resetAt) store.delete(key);
    }
  }, 5 * 60 * 1000);
}

type RateLimitConfig = {
  /** Max requests allowed in the window */
  max: number;
  /** Window size in seconds */
  windowSec: number;
};

type RateLimitResult = {
  success: boolean;
  remaining: number;
  resetAt: number;
};

export function rateLimit(
  key: string,
  config: RateLimitConfig
): RateLimitResult {
  const now = Date.now();
  const entry = store.get(key);

  if (!entry || now > entry.resetAt) {
    // New window
    const resetAt = now + config.windowSec * 1000;
    store.set(key, { count: 1, resetAt });
    return { success: true, remaining: config.max - 1, resetAt };
  }

  if (entry.count >= config.max) {
    return { success: false, remaining: 0, resetAt: entry.resetAt };
  }

  entry.count++;
  return {
    success: true,
    remaining: config.max - entry.count,
    resetAt: entry.resetAt,
  };
}

/** Extracts client IP from request headers.
 *  Prefers x-real-ip (set by Vercel to the actual client IP).
 *  Falls back to rightmost x-forwarded-for (last untrusted hop).
 */
export function getClientIp(req: Request): string {
  const real = req.headers.get("x-real-ip");
  if (real) return real.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",").map(s => s.trim()).filter(Boolean);
    return parts[parts.length - 1];
  }
  return "unknown";
}

// Preset rate limit configs
export const AUTH_RATE_LIMITS = {
  /** Login: 5 attempts per 15 minutes per IP */
  login: { max: 5, windowSec: 15 * 60 } as RateLimitConfig,
  /** Signup: 3 per hour per IP */
  signup: { max: 3, windowSec: 60 * 60 } as RateLimitConfig,
  /** Forgot password: 3 per 15 minutes per IP */
  forgotPassword: { max: 3, windowSec: 15 * 60 } as RateLimitConfig,
  /** Token refresh: 20 per minute per IP */
  refresh: { max: 20, windowSec: 60 } as RateLimitConfig,
  /** Waitlist: 5 per hour per IP */
  waitlist: { max: 5, windowSec: 60 * 60 } as RateLimitConfig,
  /** Support tickets: 3 per hour per IP */
  support: { max: 3, windowSec: 60 * 60 } as RateLimitConfig,
  /** Password reset: 3 per 15 minutes per IP */
  resetPassword: { max: 3, windowSec: 15 * 60 } as RateLimitConfig,
  /** Backup read (list/quota/download): 30 per minute per user */
  backupRead: { max: 30, windowSec: 60 } as RateLimitConfig,
  /** Backup presign (upload): 10 per minute per user */
  backupPresign: { max: 10, windowSec: 60 } as RateLimitConfig,
  /** Admin mutations: 30 per minute per IP */
  admin: { max: 30, windowSec: 60 } as RateLimitConfig,
} as const;

/** Set standard rate-limit headers on a NextResponse. */
export function setRateLimitHeaders(
  res: { headers: { set(name: string, value: string): void } },
  result: RateLimitResult,
  config: RateLimitConfig,
): void {
  res.headers.set("X-RateLimit-Limit", String(config.max));
  res.headers.set("X-RateLimit-Remaining", String(result.remaining));
  res.headers.set("Retry-After", String(Math.ceil((result.resetAt - Date.now()) / 1000)));
}
