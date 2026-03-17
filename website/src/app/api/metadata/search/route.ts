/**
 * GET /api/metadata/search?q=...&source=...&limit=12
 *
 * Unified metadata search across multiple music services.
 * Sources: apple, spotify, soundcloud, tidal, deezer, musicbrainz
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { musicServiceTokens } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { refreshSpotifyToken, refreshSoundCloudToken } from "@/lib/oauth/config";
import { decryptToken, encrypt, isEncryptionAvailable } from "@/lib/crypto";
import { siteConfig } from "@/lib/site-config";
import { rateLimit, getClientIp, setRateLimitHeaders } from "@/lib/rate-limit";
import { withCors, handlePreflight } from "@/lib/cors";

// External API responses are untyped
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExternalTrack = Record<string, any>;

/** Fetch with a 10-second timeout to prevent hanging on external APIs. */
function fetchWithTimeout(url: string, options?: RequestInit, timeoutMs = 10_000): Promise<Response> {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  // Rate limit: 30 requests per minute per IP
  const ip = getClientIp(req);
  const metadataRateLimit = { max: 30, windowSec: 60 };
  const rl = await rateLimit(`metadata:${ip}`, metadataRateLimit);
  if (!rl.success) {
    const res = NextResponse.json(
      { results: [], total: 0, error: "Too many requests" },
      { status: 429 }
    );
    setRateLimitHeaders(res, rl, metadataRateLimit);
    return withCors(res, req);
  }

  const q = req.nextUrl.searchParams.get("q")?.trim();
  const source = req.nextUrl.searchParams.get("source") || "apple";
  const limit = Math.min(Number(req.nextUrl.searchParams.get("limit") || "12"), 25);

  if (!q) {
    return withCors(NextResponse.json({ results: [], total: 0, error: "Missing query" }), req);
  }

  try {
    switch (source) {
      case "apple":
        return withCors(NextResponse.json(await searchApple(q, limit)), req);
      case "spotify":
        return withCors(NextResponse.json(await searchSpotify(q, limit, req)), req);
      case "soundcloud":
        return withCors(NextResponse.json(await searchSoundCloud(q, limit, req)), req);
      case "tidal":
        return withCors(NextResponse.json(await searchTidal(q, limit)), req);
      case "deezer":
        return withCors(NextResponse.json(await searchDeezer(q, limit)), req);
      case "musicbrainz":
        return withCors(NextResponse.json(await searchMusicBrainz(q, limit)), req);
      default:
        return withCors(NextResponse.json({ results: [], total: 0, error: `Unknown source: ${source}` }), req);
    }
  } catch (err) {
    console.error(`Metadata search error (${source}):`, err);
    return withCors(NextResponse.json({ results: [], total: 0, error: "Search failed" }), req);
  }
}

// ── Result shape ────────────────────────────────────────

interface TrackResult {
  source: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  year: number | null;
  duration_ms: number | null;
  artwork_url: string;
  store_url: string;
  preview_url: string;
  track_number: number | null;
  isrc: string | null;
  label: string | null;
  bpm: number | null;
  key: string | null;
  popularity: number | null;
}

function emptyResult(source: string, overrides?: Partial<TrackResult>): TrackResult {
  return {
    source, title: "", artist: "", album: "", genre: "", year: null,
    duration_ms: null, artwork_url: "", store_url: "", preview_url: "",
    track_number: null, isrc: null, label: null, bpm: null, key: null,
    popularity: null, ...overrides,
  };
}

// ── Apple Music (iTunes Search API — no auth) ───────────

async function searchApple(q: string, limit: number) {
  const res = await fetchWithTimeout(
    `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=${limit}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  const results: TrackResult[] = (data.results || []).map((t: ExternalTrack) => emptyResult("apple", {
    title: t.trackName || "",
    artist: t.artistName || "",
    album: t.collectionName || "",
    genre: t.primaryGenreName || "",
    year: t.releaseDate ? new Date(t.releaseDate).getFullYear() : null,
    duration_ms: t.trackTimeMillis || null,
    artwork_url: (t.artworkUrl100 || "").replace("100x100", "300x300"),
    store_url: t.trackViewUrl || "",
    preview_url: t.previewUrl || "",
    track_number: t.trackNumber || null,
    isrc: null,
    label: null,
  }));
  return { results, total: results.length };
}

// ── Spotify (requires user OAuth token) ──────────────────

async function searchSpotify(q: string, limit: number, req: NextRequest) {
  const session = await getSession(req);
  if (!session) return { results: [], total: 0, error: "not_connected" };

  const [token] = await db.select().from(musicServiceTokens)
    .where(and(eq(musicServiceTokens.userId, session.userId), eq(musicServiceTokens.provider, "spotify")))
    .limit(1);

  if (!token) return { results: [], total: 0, error: "not_connected" };

  // Decrypt tokens (migration-safe: handles both encrypted and plaintext)
  let accessToken = decryptToken(token.accessToken);
  const refreshTokenPlain = token.refreshToken ? decryptToken(token.refreshToken) : null;

  // Refresh if expired
  if (token.expiresAt && token.expiresAt < new Date()) {
    if (!refreshTokenPlain) return { results: [], total: 0, error: "not_connected" };
    const refreshed = await refreshSpotifyToken(refreshTokenPlain);
    if (!refreshed) return { results: [], total: 0, error: "not_connected" };
    accessToken = refreshed.accessToken;
    // Re-encrypt before storing
    const canEncrypt = isEncryptionAvailable();
    await db.update(musicServiceTokens).set({
      accessToken: canEncrypt ? encrypt(refreshed.accessToken) : refreshed.accessToken,
      refreshToken: canEncrypt ? encrypt(refreshed.refreshToken ?? refreshTokenPlain) : (refreshed.refreshToken ?? refreshTokenPlain),
      expiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
      updatedAt: new Date(),
    }).where(and(eq(musicServiceTokens.userId, session.userId), eq(musicServiceTokens.provider, "spotify")));
  }

  const res = await fetchWithTimeout(
    `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=${limit}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) return { results: [], total: 0, error: "Spotify API error" };
  const data = await res.json();

  const results: TrackResult[] = (data.tracks?.items || []).map((t: ExternalTrack) => emptyResult("spotify", {
    title: t.name || "",
    artist: (t.artists || []).map((a: ExternalTrack) => a.name).join(", "),
    album: t.album?.name || "",
    year: t.album?.release_date ? parseInt(t.album.release_date) : null,
    duration_ms: t.duration_ms || null,
    artwork_url: t.album?.images?.[0]?.url || "",
    store_url: t.external_urls?.spotify || "",
    preview_url: t.preview_url || "",
    track_number: t.track_number || null,
    isrc: t.external_ids?.isrc || null,
    popularity: t.popularity || null,
  }));
  return { results, total: data.tracks?.total || results.length };
}

// ── SoundCloud (requires user OAuth token) ───────────────

async function searchSoundCloud(q: string, limit: number, req: NextRequest) {
  const session = await getSession(req);
  if (!session) return { results: [], total: 0, error: "not_connected" };

  const [token] = await db.select().from(musicServiceTokens)
    .where(and(eq(musicServiceTokens.userId, session.userId), eq(musicServiceTokens.provider, "soundcloud")))
    .limit(1);

  if (!token) return { results: [], total: 0, error: "not_connected" };

  let scAccessToken = decryptToken(token.accessToken);
  const scRefreshToken = token.refreshToken ? decryptToken(token.refreshToken) : null;

  // Refresh if expired
  if (token.expiresAt && token.expiresAt < new Date()) {
    if (!scRefreshToken) return { results: [], total: 0, error: "not_connected" };
    const refreshed = await refreshSoundCloudToken(scRefreshToken);
    if (!refreshed) return { results: [], total: 0, error: "not_connected" };
    scAccessToken = refreshed.accessToken;
    const canEncrypt = isEncryptionAvailable();
    await db.update(musicServiceTokens).set({
      accessToken: canEncrypt ? encrypt(refreshed.accessToken) : refreshed.accessToken,
      refreshToken: canEncrypt ? encrypt(refreshed.refreshToken ?? scRefreshToken) : (refreshed.refreshToken ?? scRefreshToken),
      expiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
      updatedAt: new Date(),
    }).where(and(eq(musicServiceTokens.userId, session.userId), eq(musicServiceTokens.provider, "soundcloud")));
  }

  const res = await fetchWithTimeout(
    `https://api.soundcloud.com/tracks?q=${encodeURIComponent(q)}&limit=${limit}`,
    { headers: { Authorization: `OAuth ${scAccessToken}`, Accept: "application/json" } }
  );
  if (!res.ok) return { results: [], total: 0, error: "SoundCloud API error" };
  const tracks = await res.json();

  const results: TrackResult[] = (Array.isArray(tracks) ? tracks : []).map((t: ExternalTrack) => emptyResult("soundcloud", {
    title: t.title || "",
    artist: t.user?.username || "",
    album: "",
    genre: t.genre || "",
    year: t.created_at ? new Date(t.created_at).getFullYear() : null,
    duration_ms: t.duration || null,
    artwork_url: (t.artwork_url || "").replace("-large", "-t300x300"),
    store_url: t.permalink_url || "",
    preview_url: "",
    bpm: t.bpm || null,
    key: t.key_signature || null,
  }));
  return { results, total: results.length };
}

// ── TIDAL (client_credentials — no user login needed) ────

// Module-level cache — lives within a single serverless instance, re-fetched on cold starts
let tidalToken: { token: string; expiresAt: number } | null = null;
let tidalTokenPromise: Promise<string | null> | null = null;

async function getTidalToken(): Promise<string | null> {
  if (tidalToken && tidalToken.expiresAt > Date.now() + 60_000) {
    return tidalToken.token;
  }

  // Prevent concurrent refresh requests
  if (tidalTokenPromise) return tidalTokenPromise;
  tidalTokenPromise = refreshTidalToken();
  try {
    return await tidalTokenPromise;
  } finally {
    tidalTokenPromise = null;
  }
}

async function refreshTidalToken(): Promise<string | null> {
  const clientId = (process.env.TIDAL_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.TIDAL_CLIENT_SECRET ?? "").trim();
  if (!clientId || !clientSecret) return null;

  const res = await fetchWithTimeout("https://auth.tidal.com/v1/oauth2/token", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: "grant_type=client_credentials",
  });

  if (!res.ok) return null;
  const data = await res.json();
  tidalToken = {
    token: data.access_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000,
  };
  return tidalToken.token;
}

async function searchTidal(q: string, limit: number) {
  const token = await getTidalToken();
  if (!token) return { results: [], total: 0, error: "not_configured" };

  const res = await fetchWithTimeout(
    `https://openapi.tidal.com/search?query=${encodeURIComponent(q)}&type=TRACKS&limit=${limit}&countryCode=US`,
    { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.tidal.v1+json" } }
  );
  if (!res.ok) return { results: [], total: 0, error: "TIDAL API error" };
  const data = await res.json();

  const items = data.tracks || [];
  const results: TrackResult[] = items.map((t: ExternalTrack) => {
    const resource = t.resource || t;
    return emptyResult("tidal", {
      title: resource.title || "",
      artist: (resource.artists || []).map((a: ExternalTrack) => a.name).join(", "),
      album: resource.album?.title || "",
      duration_ms: resource.duration ? resource.duration * 1000 : null,
      artwork_url: resource.album?.imageCover?.[0]?.url || "",
      store_url: resource.tidalUrl || "",
      isrc: resource.isrc || null,
      bpm: resource.properties?.bpm ? Number(resource.properties.bpm[0]) : null,
      key: resource.properties?.key ? resource.properties.key[0] : null,
    });
  });
  return { results, total: data.metadata?.total || results.length };
}

// ── Deezer (no auth needed) ──────────────────────────────

async function searchDeezer(q: string, limit: number) {
  const res = await fetchWithTimeout(
    `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=${limit}`
  );
  if (!res.ok) return { results: [], total: 0, error: "Deezer API error" };
  const data = await res.json();

  const results: TrackResult[] = (data.data || []).map((t: ExternalTrack) => emptyResult("deezer", {
    title: t.title || "",
    artist: t.artist?.name || "",
    album: t.album?.title || "",
    duration_ms: t.duration ? t.duration * 1000 : null,
    artwork_url: t.album?.cover_medium || "",
    store_url: t.link || "",
    preview_url: t.preview || "",
  }));
  return { results, total: data.total || results.length };
}

// ── MusicBrainz (no auth — just User-Agent) ─────────────

async function searchMusicBrainz(q: string, limit: number) {
  const res = await fetchWithTimeout(
    `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(q)}&limit=${limit}&fmt=json`,
    { headers: { "User-Agent": `Cadence/1.0 (${siteConfig.url})` } }
  );
  if (!res.ok) return { results: [], total: 0, error: "MusicBrainz API error" };
  const data = await res.json();

  const results: TrackResult[] = (data.recordings || []).map((r: ExternalTrack) => {
    const release = r.releases?.[0];
    return emptyResult("musicbrainz", {
      title: r.title || "",
      artist: (r["artist-credit"] || []).map((a: ExternalTrack) => a.name).join(""),
      album: release?.title || "",
      year: release?.date ? parseInt(release.date) : null,
      duration_ms: r.length || null,
      isrc: r.isrcs?.[0] || null,
      label: release?.["label-info"]?.[0]?.label?.name || null,
    });
  });
  return { results, total: data.count || results.length };
}
