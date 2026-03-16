/**
 * POST /api/metadata/analyze
 *
 * Cross-service metadata analysis. Searches all available services for a track,
 * aggregates results, and returns a field-by-field diff against current metadata.
 *
 * Body: { title, artist, currentMetadata?: { album, genre, year, bpm, key, label } }
 * Returns: { best_match, best_score, diff[], service_counts, top_results[] }
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { musicServiceTokens } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { refreshSpotifyToken } from "@/lib/oauth/config";
import { decryptToken, encrypt, isEncryptionAvailable } from "@/lib/crypto";
import { siteConfig } from "@/lib/site-config";
import { rateLimit, getClientIp, setRateLimitHeaders } from "@/lib/rate-limit";
import { withCors, handlePreflight } from "@/lib/cors";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type ExternalTrack = Record<string, any>;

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

interface DiffField {
  field: string;
  current: string | number | null;
  suggested: string | number | null;
  changed: boolean;
  confidence: number;
  apply: boolean;
}

function fetchWithTimeout(url: string, options?: RequestInit, timeoutMs = 10_000): Promise<Response> {
  return fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
}

function emptyResult(source: string, overrides?: Partial<TrackResult>): TrackResult {
  return {
    source, title: "", artist: "", album: "", genre: "", year: null,
    duration_ms: null, artwork_url: "", store_url: "", preview_url: "",
    track_number: null, isrc: null, label: null, bpm: null, key: null,
    popularity: null, ...overrides,
  };
}

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await rateLimit(`analyze:${ip}`, { max: 15, windowSec: 60 });
  if (!rl.success) {
    const res = NextResponse.json({ error: "Too many requests" }, { status: 429 });
    setRateLimitHeaders(res, rl, { max: 15, windowSec: 60 });
    return withCors(res, req);
  }

  const session = await getSession(req);
  if (!session) {
    return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
  }

  let body: { title?: string; artist?: string; currentMetadata?: Record<string, string | number | null> };
  try {
    body = await req.json();
  } catch {
    return withCors(NextResponse.json({ error: "Invalid JSON" }, { status: 400 }), req);
  }

  const title = body.title?.trim();
  const artist = body.artist?.trim();
  if (!title || !artist) {
    return withCors(NextResponse.json({ error: "title and artist are required" }, { status: 400 }), req);
  }

  const q = `${artist} ${title}`;
  const current = body.currentMetadata ?? {};

  try {
    // Search all available services in parallel
    const searches = await Promise.allSettled([
      searchApple(q),
      searchSpotify(q, session.userId),
      searchSoundCloud(q, session.userId),
      searchTidal(q),
      searchDeezer(q),
      searchMusicBrainz(q),
    ]);

    const serviceNames = ["apple", "spotify", "soundcloud", "tidal", "deezer", "musicbrainz"];
    const allResults: TrackResult[] = [];
    const serviceCounts: Record<string, number> = {};

    for (let i = 0; i < searches.length; i++) {
      const result = searches[i];
      if (result.status === "fulfilled" && result.value.length > 0) {
        serviceCounts[serviceNames[i]] = result.value.length;
        allResults.push(...result.value);
      }
    }

    if (allResults.length === 0) {
      return withCors(NextResponse.json({
        track_title: title,
        track_artist: artist,
        best_match: null,
        best_score: 0,
        diff: [],
        service_counts: serviceCounts,
        top_results: [],
      }), req);
    }

    // Score each result against the query
    const scored = allResults.map((r) => ({
      ...r,
      _score: matchScore(title, artist, r.title, r.artist),
    }));
    scored.sort((a, b) => b._score - a._score);

    const bestMatch = scored[0];
    const topResults = scored.slice(0, 12);

    // Build diff from consensus across top matches
    const diff = buildDiff(current, scored.filter((s) => s._score >= 40).slice(0, 20));

    return withCors(NextResponse.json({
      track_title: title,
      track_artist: artist,
      best_match: bestMatch,
      best_score: bestMatch._score,
      diff,
      service_counts: serviceCounts,
      top_results: topResults,
    }), req);
  } catch (err) {
    console.error("Metadata analyze error:", err);
    return withCors(NextResponse.json({ error: "Analysis failed" }, { status: 500 }), req);
  }
}

// ── Scoring ──────────────────────────────────────────────

function normalize(s: string): string {
  return s.toLowerCase().replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
}

function matchScore(qTitle: string, qArtist: string, rTitle: string, rArtist: string): number {
  const nt = normalize(qTitle);
  const na = normalize(qArtist);
  const rt = normalize(rTitle);
  const ra = normalize(rArtist);

  let titleScore = 0;
  if (nt === rt) titleScore = 100;
  else if (rt.includes(nt) || nt.includes(rt)) titleScore = 70;
  else {
    const words = nt.split(" ");
    const matched = words.filter((w) => rt.includes(w)).length;
    titleScore = words.length > 0 ? (matched / words.length) * 50 : 0;
  }

  let artistScore = 0;
  if (na === ra) artistScore = 100;
  else if (ra.includes(na) || na.includes(ra)) artistScore = 70;
  else {
    const words = na.split(" ");
    const matched = words.filter((w) => ra.includes(w)).length;
    artistScore = words.length > 0 ? (matched / words.length) * 50 : 0;
  }

  return Math.round(titleScore * 0.6 + artistScore * 0.4);
}

// ── Diff builder ─────────────────────────────────────────

function buildDiff(current: Record<string, string | number | null>, matches: TrackResult[]): DiffField[] {
  const FIELDS = ["title", "artist", "album", "genre", "year", "label", "bpm", "key"] as const;
  const diff: DiffField[] = [];

  for (const field of FIELDS) {
    // Gather non-empty values from all matches
    const values: (string | number)[] = [];
    for (const m of matches) {
      const v = m[field as keyof TrackResult];
      if (v !== null && v !== undefined && v !== "") values.push(v as string | number);
    }

    if (values.length === 0) continue;

    // Find the most common value (consensus)
    const counts = new Map<string, { value: string | number; count: number }>();
    for (const v of values) {
      const key = String(v).toLowerCase().trim();
      const existing = counts.get(key);
      if (existing) existing.count++;
      else counts.set(key, { value: v, count: 1 });
    }

    let bestValue: string | number = values[0];
    let bestCount = 0;
    for (const entry of counts.values()) {
      if (entry.count > bestCount) {
        bestCount = entry.count;
        bestValue = entry.value;
      }
    }

    const confidence = Math.min(100, Math.round((bestCount / matches.length) * 100));
    const currentVal = current[field] ?? null;
    const suggestedVal = bestValue;

    const currentNorm = currentVal != null ? String(currentVal).toLowerCase().trim() : "";
    const suggestedNorm = String(suggestedVal).toLowerCase().trim();
    const changed = currentNorm !== suggestedNorm && suggestedNorm !== "";

    diff.push({
      field,
      current: currentVal,
      suggested: suggestedVal,
      changed,
      confidence,
      apply: changed && confidence >= 50,
    });
  }

  return diff;
}

// ── Per-service search helpers (1 result each for speed) ──

async function searchApple(q: string): Promise<TrackResult[]> {
  try {
    const res = await fetchWithTimeout(
      `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=3`
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.results || []).map((t: ExternalTrack) => emptyResult("apple", {
      title: t.trackName || "", artist: t.artistName || "", album: t.collectionName || "",
      genre: t.primaryGenreName || "",
      year: t.releaseDate ? new Date(t.releaseDate).getFullYear() : null,
      duration_ms: t.trackTimeMillis || null,
      artwork_url: (t.artworkUrl100 || "").replace("100x100", "300x300"),
      store_url: t.trackViewUrl || "", preview_url: t.previewUrl || "",
    }));
  } catch { return []; }
}

async function searchSpotify(q: string, userId: string): Promise<TrackResult[]> {
  try {
    const [token] = await db.select().from(musicServiceTokens)
      .where(and(eq(musicServiceTokens.userId, userId), eq(musicServiceTokens.provider, "spotify")))
      .limit(1);
    if (!token) return [];

    let accessToken = decryptToken(token.accessToken);
    const refreshTokenPlain = token.refreshToken ? decryptToken(token.refreshToken) : null;

    if (token.expiresAt && token.expiresAt < new Date()) {
      if (!refreshTokenPlain) return [];
      const refreshed = await refreshSpotifyToken(refreshTokenPlain);
      if (!refreshed) return [];
      accessToken = refreshed.accessToken;
      const canEncrypt = isEncryptionAvailable();
      await db.update(musicServiceTokens).set({
        accessToken: canEncrypt ? encrypt(refreshed.accessToken) : refreshed.accessToken,
        refreshToken: canEncrypt ? encrypt(refreshed.refreshToken ?? refreshTokenPlain) : (refreshed.refreshToken ?? refreshTokenPlain),
        expiresAt: new Date(Date.now() + refreshed.expiresIn * 1000),
        updatedAt: new Date(),
      }).where(and(eq(musicServiceTokens.userId, userId), eq(musicServiceTokens.provider, "spotify")));
    }

    const res = await fetchWithTimeout(
      `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=3`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.tracks?.items || []).map((t: ExternalTrack) => emptyResult("spotify", {
      title: t.name || "", artist: (t.artists || []).map((a: ExternalTrack) => a.name).join(", "),
      album: t.album?.name || "",
      year: t.album?.release_date ? parseInt(t.album.release_date) : null,
      duration_ms: t.duration_ms || null,
      artwork_url: t.album?.images?.[0]?.url || "", store_url: t.external_urls?.spotify || "",
      preview_url: t.preview_url || "", isrc: t.external_ids?.isrc || null,
      popularity: t.popularity || null,
    }));
  } catch { return []; }
}

async function searchSoundCloud(q: string, userId: string): Promise<TrackResult[]> {
  try {
    const [token] = await db.select().from(musicServiceTokens)
      .where(and(eq(musicServiceTokens.userId, userId), eq(musicServiceTokens.provider, "soundcloud")))
      .limit(1);
    if (!token) return [];
    const accessToken = decryptToken(token.accessToken);
    const res = await fetchWithTimeout(
      `https://api.soundcloud.com/tracks?q=${encodeURIComponent(q)}&limit=3`,
      { headers: { Authorization: `OAuth ${accessToken}`, Accept: "application/json" } }
    );
    if (!res.ok) return [];
    const tracks = await res.json();
    return (Array.isArray(tracks) ? tracks : []).map((t: ExternalTrack) => emptyResult("soundcloud", {
      title: t.title || "", artist: t.user?.username || "", genre: t.genre || "",
      year: t.created_at ? new Date(t.created_at).getFullYear() : null,
      duration_ms: t.duration || null,
      artwork_url: (t.artwork_url || "").replace("-large", "-t300x300"),
      store_url: t.permalink_url || "", bpm: t.bpm || null, key: t.key_signature || null,
    }));
  } catch { return []; }
}

// Module-level TIDAL token cache (shared with search route in same instance)
let tidalToken: { token: string; expiresAt: number } | null = null;
let tidalTokenPromise: Promise<string | null> | null = null;

async function getTidalToken(): Promise<string | null> {
  if (tidalToken && tidalToken.expiresAt > Date.now() + 60_000) return tidalToken.token;
  if (tidalTokenPromise) return tidalTokenPromise;
  tidalTokenPromise = (async () => {
    const clientId = (process.env.TIDAL_CLIENT_ID ?? "").trim();
    const clientSecret = (process.env.TIDAL_CLIENT_SECRET ?? "").trim();
    if (!clientId || !clientSecret) return null;
    const res = await fetchWithTimeout("https://auth.tidal.com/v1/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` },
      body: "grant_type=client_credentials",
    });
    if (!res.ok) return null;
    const data = await res.json();
    tidalToken = { token: data.access_token, expiresAt: Date.now() + (data.expires_in || 3600) * 1000 };
    return tidalToken.token;
  })();
  try { return await tidalTokenPromise; } finally { tidalTokenPromise = null; }
}

async function searchTidal(q: string): Promise<TrackResult[]> {
  try {
    const token = await getTidalToken();
    if (!token) return [];
    const res = await fetchWithTimeout(
      `https://openapi.tidal.com/search?query=${encodeURIComponent(q)}&type=TRACKS&limit=3&countryCode=US`,
      { headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.tidal.v1+json" } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.tracks || []).map((t: ExternalTrack) => {
      const r = t.resource || t;
      return emptyResult("tidal", {
        title: r.title || "", artist: (r.artists || []).map((a: ExternalTrack) => a.name).join(", "),
        album: r.album?.title || "", duration_ms: r.duration ? r.duration * 1000 : null,
        artwork_url: r.album?.imageCover?.[0]?.url || "", store_url: r.tidalUrl || "",
        isrc: r.isrc || null,
        bpm: r.properties?.bpm ? Number(r.properties.bpm[0]) : null,
        key: r.properties?.key ? r.properties.key[0] : null,
      });
    });
  } catch { return []; }
}

async function searchDeezer(q: string): Promise<TrackResult[]> {
  try {
    const res = await fetchWithTimeout(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=3`);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.data || []).map((t: ExternalTrack) => emptyResult("deezer", {
      title: t.title || "", artist: t.artist?.name || "", album: t.album?.title || "",
      duration_ms: t.duration ? t.duration * 1000 : null,
      artwork_url: t.album?.cover_medium || "", store_url: t.link || "", preview_url: t.preview || "",
    }));
  } catch { return []; }
}

async function searchMusicBrainz(q: string): Promise<TrackResult[]> {
  try {
    const res = await fetchWithTimeout(
      `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(q)}&limit=3&fmt=json`,
      { headers: { "User-Agent": `Cadence/1.0 (${siteConfig.url})` } }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.recordings || []).map((r: ExternalTrack) => {
      const release = r.releases?.[0];
      return emptyResult("musicbrainz", {
        title: r.title || "",
        artist: (r["artist-credit"] || []).map((a: ExternalTrack) => a.name).join(""),
        album: release?.title || "", year: release?.date ? parseInt(release.date) : null,
        duration_ms: r.length || null, isrc: r.isrcs?.[0] || null,
        label: release?.["label-info"]?.[0]?.label?.name || null,
      });
    });
  } catch { return []; }
}
