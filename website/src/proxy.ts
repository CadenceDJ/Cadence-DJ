import { NextRequest, NextResponse } from "next/server";
import { ALLOWED_ORIGINS } from "@/lib/cors";

/**
 * Next.js Proxy (middleware): security headers + route protection + CORS.
 * Admin authorization is handled at the API/page level (not here) because
 * NextAuth session cookies are encrypted and cannot be decoded in edge proxy.
 */

const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), microphone=(), geolocation=(), browsing-topics=()",
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Content-Security-Policy": [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https://*.gravatar.com https://*.public.blob.vercel-storage.com https://*.cadencedj.com",
    "connect-src 'self' https://challenges.cloudflare.com https://api.stripe.com",
    "frame-src https://challenges.cloudflare.com https://js.stripe.com",
    "object-src 'none'",
    "base-uri 'self'",
  ].join("; "),
};

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const origin = req.headers.get("origin") ?? "";

  // ── Rescue desktop OAuth when NextAuth loses callbackUrl ──
  // Apple Sign In uses response_mode=form_post (cross-site POST).
  // SameSite=Lax cookies aren't sent on cross-site POSTs, so NextAuth
  // loses the callbackUrl and defaults to "/". The login page sets a
  // short-lived cookie before initiating OAuth — if we see it on "/",
  // redirect to the desktop-oauth-callback to complete the flow.
  if (pathname === "/" && req.cookies.get("cadence_desktop_oauth")?.value) {
    const callbackUrl = new URL("/api/auth/desktop-oauth-callback", req.url);
    const res = NextResponse.redirect(callbackUrl);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      res.headers.set(k, v);
    }
    return res;
  }

  // ── CORS for desktop app API requests ─────────────────
  if (pathname.startsWith("/api/") && ALLOWED_ORIGINS.includes(origin)) {
    // Handle preflight OPTIONS
    if (req.method === "OPTIONS") {
      const res = new NextResponse(null, { status: 204 });
      res.headers.set("Access-Control-Allow-Origin", origin);
      res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
      res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
      res.headers.set("Access-Control-Max-Age", "86400");
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        res.headers.set(k, v);
      }
      return res;
    }

    // For actual requests, add CORS headers via next()
    const res = NextResponse.next();
    res.headers.set("Access-Control-Allow-Origin", origin);
    res.headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    res.headers.set("Access-Control-Allow-Headers", "Content-Type, Authorization");
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      res.headers.set(k, v);
    }
    return res;
  }

  // ── Protected routes: require session cookie ──────────
  if (pathname.startsWith("/account") || pathname.startsWith("/admin") || pathname.startsWith("/download")) {
    const sessionToken =
      req.cookies.get("__Secure-authjs.session-token") ??
      req.cookies.get("authjs.session-token") ??
      req.cookies.get("__Secure-next-auth.session-token") ??
      req.cookies.get("next-auth.session-token");

    if (!sessionToken) {
      const loginUrl = new URL("/login", req.url);
      loginUrl.searchParams.set("callbackUrl", pathname);
      const res = NextResponse.redirect(loginUrl);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        res.headers.set(k, v);
      }
      return res;
    }

    // Admin routes: verify via /api/admin/check at the page level.
    // NextAuth session tokens are encrypted (not standard JWTs), so we
    // cannot decode them in edge proxy. The admin check happens client-
    // side via the /api/admin/check endpoint and server-side in each
    // admin API route. The proxy only ensures the user is authenticated.
  }

  // ── Apply security headers to all responses ───────────
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    res.headers.set(k, v);
  }
  return res;
}

export const config = {
  matcher: [
    /*
     * Match all paths except static files and Next.js internals.
     * This ensures security headers are applied everywhere.
     */
    "/((?!_next/static|_next/image|favicon.ico|icon-|apple-touch-icon).*)",
  ],
};
