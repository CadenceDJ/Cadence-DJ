/**
 * Cloudflare Turnstile server-side verification.
 *
 * Env vars needed:
 *   TURNSTILE_SECRET_KEY — from Cloudflare dashboard
 *   NEXT_PUBLIC_TURNSTILE_SITE_KEY — for client-side widget
 *
 * In development (no secret key), verification is skipped.
 */

const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstileToken(
  token: string | null | undefined,
  ip?: string
): Promise<{ success: boolean; error?: string }> {
  const secret = process.env.TURNSTILE_SECRET_KEY;

  // In production, block if Turnstile is not configured
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      console.error("TURNSTILE_SECRET_KEY not set in production — blocking request");
      return { success: false, error: "CAPTCHA service unavailable" };
    }
    return { success: true }; // Skip in dev only
  }

  if (!token) {
    return { success: false, error: "CAPTCHA verification required" };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token,
      ...(ip ? { remoteip: ip } : {}),
    });

    const res = await fetch(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });

    if (!res.ok) {
      console.error("Turnstile API returned", res.status);
      return { success: false, error: "CAPTCHA verification unavailable" };
    }

    const data = await res.json();

    if (data.success) {
      return { success: true };
    }

    return {
      success: false,
      error: "CAPTCHA verification failed. Please try again.",
    };
  } catch (err) {
    console.error("Turnstile verification error:", err);
    if (process.env.NODE_ENV === "production") {
      return { success: false, error: "CAPTCHA verification unavailable" };
    }
    return { success: true }; // Fail open in dev only
  }
}
