/**
 * OAuth configuration for music service integrations.
 * Spotify uses Authorization Code + PKCE (no client secret needed).
 * SoundCloud uses standard Authorization Code flow.
 */
import { SignJWT, jwtVerify } from "jose";
import { randomBytes, createHash } from "crypto";
import { getAuthSecret } from "@/lib/auth/jwt";

// ── Provider credentials (from env) ─────────────────────
const SPOTIFY_CLIENT_ID = (process.env.SPOTIFY_CLIENT_ID ?? "").trim();
const SOUNDCLOUD_CLIENT_ID = (process.env.SOUNDCLOUD_CLIENT_ID ?? "").trim();
const SOUNDCLOUD_CLIENT_SECRET = (process.env.SOUNDCLOUD_CLIENT_SECRET ?? "").trim();
const TIDAL_CLIENT_ID = (process.env.TIDAL_CLIENT_ID ?? "").trim();
const TIDAL_CLIENT_SECRET = (process.env.TIDAL_CLIENT_SECRET ?? "").trim();

const CALLBACK_BASE = process.env.NEXT_PUBLIC_APP_URL?.trim()
  ? `${process.env.NEXT_PUBLIC_APP_URL.trim()}/api/oauth`
  : "https://cadencedj.com/api/oauth";

const SPOTIFY_SCOPES = "user-read-private user-read-email";

// ── State JWT (encodes PKCE verifier for serverless) ────

/** Reuse the shared auth secret for OAuth state tokens. */
const getOAuthSecret = getAuthSecret;

export interface OAuthStatePayload {
  provider: string;
  verifier?: string; // PKCE verifier (Spotify only)
  dev?: boolean;     // Dev mode — callback redirects to localhost:8429
  jti?: string;      // Unique token ID for replay prevention
}

/**
 * In-memory set of consumed state token JTIs.
 * Entries auto-expire after 15 minutes (state TTL is 10 min + buffer).
 */
const usedStateJtis = new Map<string, number>();

// Cleanup expired JTIs every 5 minutes
if (typeof setInterval !== "undefined") {
  setInterval(() => {
    const now = Date.now();
    for (const [jti, expiresAt] of usedStateJtis) {
      if (now > expiresAt) usedStateJtis.delete(jti);
    }
  }, 5 * 60 * 1000);
}

/** Create a signed JWT encoding the OAuth state (10 min TTL). */
export async function createStateToken(payload: OAuthStatePayload): Promise<string> {
  const jti = randomBytes(16).toString("base64url");
  return new SignJWT({ ...payload, jti } as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(getOAuthSecret());
}

/** Verify and decode an OAuth state JWT. Returns null if invalid, expired, or already used. Consumes the JTI (replay prevention). */
export async function verifyStateToken(token: string): Promise<OAuthStatePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getOAuthSecret());
    const statePayload = payload as unknown as OAuthStatePayload;

    // Replay prevention: reject if jti was already consumed
    const jti = statePayload.jti;
    if (jti) {
      if (usedStateJtis.has(jti)) return null;
      // Mark as used with 15 min expiry (state TTL is 10 min + 5 min buffer)
      usedStateJtis.set(jti, Date.now() + 15 * 60 * 1000);
    }

    return statePayload;
  } catch {
    return null;
  }
}

/** Peek at a state JWT without consuming it (no replay prevention). Use for read-only checks like the callback redirect. */
export async function peekStateToken(token: string): Promise<OAuthStatePayload | null> {
  try {
    const { payload } = await jwtVerify(token, getOAuthSecret());
    return payload as unknown as OAuthStatePayload;
  } catch {
    return null;
  }
}

// ── PKCE helpers ────────────────────────────────────────

function pkceVerifier(): string {
  return randomBytes(32).toString("base64url");
}

function pkceChallenge(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

// ── Auth URL generators ─────────────────────────────────

export async function spotifyAuthUrl(dev?: boolean): Promise<{ url: string; state: string }> {
  const verifier = pkceVerifier();
  const challenge = pkceChallenge(verifier);
  const state = await createStateToken({ provider: "spotify", verifier, dev: dev || undefined });

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: `${CALLBACK_BASE}/spotify/callback`,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
    scope: SPOTIFY_SCOPES,
    show_dialog: "false",
  });

  return {
    url: `https://accounts.spotify.com/authorize?${params}`,
    state,
  };
}

export async function soundcloudAuthUrl(dev?: boolean): Promise<{ url: string; state: string }> {
  const state = await createStateToken({ provider: "soundcloud", dev: dev || undefined });

  const params = new URLSearchParams({
    client_id: SOUNDCLOUD_CLIENT_ID,
    redirect_uri: `${CALLBACK_BASE}/soundcloud/callback`,
    response_type: "code",
    state,
  });

  return {
    url: `https://secure.soundcloud.com/connect?${params}`,
    state,
  };
}

// ── Token exchange ──────────────────────────────────────

export async function spotifyExchange(
  code: string,
  verifier: string
): Promise<{ accessToken: string; refreshToken: string; expiresIn: number } | { error: string }> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: SPOTIFY_CLIENT_ID,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${CALLBACK_BASE}/spotify/callback`,
      code_verifier: verifier,
    }),
  });

  if (!res.ok) return { error: `Spotify token exchange failed (${res.status})` };
  const data = await res.json();
  if (data.error) return { error: data.error_description || data.error };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in || 3600,
  };
}

export async function soundcloudExchange(
  code: string
): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number } | { error: string }> {
  const res = await fetch("https://api.soundcloud.com/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams({
      client_id: SOUNDCLOUD_CLIENT_ID,
      client_secret: SOUNDCLOUD_CLIENT_SECRET,
      redirect_uri: `${CALLBACK_BASE}/soundcloud/callback`,
      grant_type: "authorization_code",
      code,
    }),
  });

  if (!res.ok) return { error: `SoundCloud token exchange failed (${res.status})` };
  const data = await res.json();
  if (data.error) return { error: data.error_description || data.error };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in || 3600,
  };
}

// ── Profile fetchers ────────────────────────────────────

export async function fetchSpotifyProfile(accessToken: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch("https://api.spotify.com/v1/me", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return {};
    const data = await res.json();
    const images = (data.images as Array<{ url: string }>) || [];
    return {
      display_name: data.display_name || data.id || "",
      email: data.email || "",
      country: data.country || "",
      avatar_url: images[0]?.url || "",
      spotify_url: data.external_urls?.spotify || "",
      plan: data.product || "",
    };
  } catch {
    return {};
  }
}

export async function fetchSoundcloudProfile(accessToken: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch("https://api.soundcloud.com/me", {
      headers: {
        Authorization: `OAuth ${accessToken}`,
        Accept: "application/json",
      },
    });
    if (!res.ok) return {};
    const data = await res.json();
    return {
      display_name: data.full_name || data.username || "",
      username: data.username || "",
      avatar_url: (data.avatar_url || "").replace("-large", "-t200x200"),
      followers: data.followers_count || 0,
    };
  } catch {
    return {};
  }
}

// ── TIDAL OAuth ─────────────────────────────────────────

const TIDAL_SCOPES = "user.read collection.read";

export async function tidalAuthUrl(dev?: boolean): Promise<{ url: string; state: string }> {
  // TIDAL uses PKCE too
  const verifier = pkceVerifier();
  const challenge = pkceChallenge(verifier);
  const state = await createStateToken({ provider: "tidal", verifier, dev: dev || undefined });

  const params = new URLSearchParams({
    client_id: TIDAL_CLIENT_ID,
    response_type: "code",
    redirect_uri: `${CALLBACK_BASE}/tidal/callback`,
    code_challenge_method: "S256",
    code_challenge: challenge,
    state,
    scope: TIDAL_SCOPES,
  });

  return {
    url: `https://login.tidal.com/authorize?${params}`,
    state,
  };
}

export async function tidalExchange(
  code: string,
  verifier: string
): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number } | { error: string }> {
  const res = await fetch("https://auth.tidal.com/v1/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: TIDAL_CLIENT_ID,
      grant_type: "authorization_code",
      code,
      redirect_uri: `${CALLBACK_BASE}/tidal/callback`,
      code_verifier: verifier,
    }),
  });

  if (!res.ok) return { error: `TIDAL token exchange failed (${res.status})` };
  const data = await res.json();
  if (data.error) return { error: data.error_description || data.error };

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresIn: data.expires_in || 3600,
  };
}

export async function fetchTidalProfile(accessToken: string): Promise<Record<string, unknown>> {
  try {
    const res = await fetch("https://openapi.tidal.com/users/me", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.tidal.v1+json",
      },
    });
    if (!res.ok) return {};
    const data = await res.json();
    return {
      display_name: data.username || data.firstName || "",
      email: data.email || "",
      country: data.countryCode || "",
    };
  } catch {
    return {};
  }
}

export async function refreshTidalToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number } | null> {
  try {
    const res = await fetch("https://auth.tidal.com/v1/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: TIDAL_CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data.error) return null;

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in || 3600,
    };
  } catch {
    return null;
  }
}

// ── Spotify token refresh ───────────────────────────────

export async function refreshSpotifyToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number } | null> {
  try {
    const res = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: SPOTIFY_CLIENT_ID,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data.error) return null;

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in || 3600,
    };
  } catch {
    return null;
  }
}

export async function refreshSoundCloudToken(
  refreshToken: string
): Promise<{ accessToken: string; refreshToken?: string; expiresIn: number } | null> {
  try {
    const res = await fetch("https://api.soundcloud.com/oauth2/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: SOUNDCLOUD_CLIENT_ID,
        client_secret: SOUNDCLOUD_CLIENT_SECRET,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data.error) return null;

    return {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresIn: data.expires_in || 3600,
    };
  } catch {
    return null;
  }
}
