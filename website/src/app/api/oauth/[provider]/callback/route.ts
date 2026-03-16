/**
 * GET /api/oauth/[provider]/callback
 *
 * OAuth redirect target. Spotify/SoundCloud redirect here after user approves.
 * Redirects to the desktop app via:
 *   - cadence:// deep link (production builds)
 *   - http://127.0.0.1:8429 (dev mode, when state contains dev flag)
 */
import { NextRequest, NextResponse } from "next/server";
import { verifyStateToken } from "@/lib/oauth/config";

/** Escape user-controlled values before interpolating into HTML. */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;")
    .replace(/`/g, "&#96;");
}

const VALID_PROVIDERS = new Set(["spotify", "soundcloud", "tidal"]);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  if (!VALID_PROVIDERS.has(provider)) {
    return new NextResponse(errorPage(provider, "Unknown provider."), {
      status: 400,
      headers: { "Content-Type": "text/html" },
    });
  }
  const code = req.nextUrl.searchParams.get("code") || "";
  const state = req.nextUrl.searchParams.get("state") || "";
  const error = req.nextUrl.searchParams.get("error") || "";

  if (error) {
    return new NextResponse(errorPage(provider, error), {
      headers: { "Content-Type": "text/html" },
    });
  }

  if (!code || !state) {
    return new NextResponse(errorPage(provider, "Missing code or state parameter."), {
      headers: { "Content-Type": "text/html" },
    });
  }

  // Check if this is a dev-mode request by peeking at the state JWT
  let isDev = false;
  try {
    const statePayload = await verifyStateToken(state);
    if (statePayload?.dev) isDev = true;
  } catch { /* non-fatal — default to production deep link */ }

  // Build the redirect URL
  const callbackPath = `/oauth/${provider}/callback?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
  const redirectUrl = isDev
    ? `http://127.0.0.1:8429${callbackPath}`
    : `cadence:/${callbackPath}`;

  return new NextResponse(redirectPage(provider, redirectUrl), {
    headers: { "Content-Type": "text/html" },
  });
}

function redirectPage(provider: string, redirectUrl: string): string {
  const label = provider === "spotify" ? "Spotify" : provider === "soundcloud" ? "SoundCloud" : provider === "tidal" ? "TIDAL" : escapeHtml(provider);
  return `<!DOCTYPE html><html><head>
<title>Connecting ${label}...</title>
<meta charset="utf-8"/>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;
         background:#0b0b14; color:#fff; display:flex; align-items:center;
         justify-content:center; min-height:100vh; flex-direction:column; gap:16px; }
  .spinner { width:32px; height:32px; border:3px solid rgba(255,255,255,.12);
             border-top-color:#fff; border-radius:50%; animation:spin 0.8s linear infinite; }
  @keyframes spin { to { transform:rotate(360deg); } }
  h1 { font-size:20px; font-weight:700; }
  p  { font-size:13px; color:rgba(255,255,255,.48); }
</style>
</head><body>
<div class="spinner"></div>
<h1>Returning to Cadence...</h1>
<p>If the app doesn't open, <a href="${redirectUrl}" style="color:#6656B2">click here</a>.</p>
<script>
  window.location.href = ${JSON.stringify(redirectUrl)};
  setTimeout(() => window.close(), 3000);
</script>
</body></html>`;
}

function errorPage(provider: string, message: string): string {
  const label = provider === "spotify" ? "Spotify" : provider === "soundcloud" ? "SoundCloud" : escapeHtml(provider);
  return `<!DOCTYPE html><html><head>
<title>Connection failed</title>
<meta charset="utf-8"/>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text",sans-serif;
         background:#0b0b14; color:#fff; display:flex; align-items:center;
         justify-content:center; min-height:100vh; flex-direction:column; gap:12px; }
  h1 { font-size:20px; font-weight:800; color:#ff453a; }
  p  { font-size:13px; color:rgba(255,255,255,.48); max-width:360px; text-align:center; }
</style>
</head><body>
<div style="font-size:48px">&#10060;</div>
<h1>Could not connect to ${label}</h1>
<p>${escapeHtml(message)}</p>
<p>Close this tab and try again in Cadence.</p>
</body></html>`;
}
