/**
 * POST /api/oauth/exchange
 *
 * Exchanges an OAuth authorization code for access + refresh tokens.
 * Requires Cadence auth (Bearer token).
 *
 * Body: { provider: string, code: string, state: string }
 */
import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { db } from "@/lib/db";
import { musicServiceTokens } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import {
  verifyStateToken,
  spotifyExchange,
  soundcloudExchange,
  tidalExchange,
  fetchSpotifyProfile,
  fetchSoundcloudProfile,
  fetchTidalProfile,
} from "@/lib/oauth/config";
import { encrypt, isEncryptionAvailable } from "@/lib/crypto";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
  }

  const body = await req.json().catch(() => ({}));
  const { provider, code, state } = body;

  if (
    typeof provider !== "string" || !provider ||
    typeof code !== "string" || !code ||
    typeof state !== "string" || !state
  ) {
    return withCors(NextResponse.json({ error: "Missing provider, code, or state" }, { status: 400 }), req);
  }

  // Verify the state token and extract PKCE verifier
  const statePayload = await verifyStateToken(state);
  if (!statePayload || statePayload.provider !== provider) {
    return withCors(NextResponse.json(
      { error: "Invalid or expired state. Please try connecting again." },
      { status: 400 }
    ), req);
  }

  // Exchange the code for tokens
  let result: { accessToken: string; refreshToken?: string; expiresIn: number } | { error: string };

  if (provider === "spotify") {
    if (!statePayload.verifier) {
      return withCors(NextResponse.json({ error: "Missing PKCE verifier" }, { status: 400 }), req);
    }
    result = await spotifyExchange(code, statePayload.verifier);
  } else if (provider === "soundcloud") {
    result = await soundcloudExchange(code);
  } else if (provider === "tidal") {
    if (!statePayload.verifier) {
      return withCors(NextResponse.json({ error: "Missing PKCE verifier" }, { status: 400 }), req);
    }
    result = await tidalExchange(code, statePayload.verifier);
  } else {
    return withCors(NextResponse.json({ error: `Unknown provider: ${provider}` }, { status: 400 }), req);
  }

  if ("error" in result) {
    return withCors(NextResponse.json({ error: result.error }, { status: 400 }), req);
  }

  // Fetch user profile from the service
  const profile = provider === "spotify"
    ? await fetchSpotifyProfile(result.accessToken)
    : provider === "tidal"
    ? await fetchTidalProfile(result.accessToken)
    : await fetchSoundcloudProfile(result.accessToken);

  const now = new Date();
  const expiresAt = new Date(Date.now() + result.expiresIn * 1000);

  // Encrypt tokens at rest if encryption key is available
  const canEncrypt = isEncryptionAvailable();
  const storedAccessToken = canEncrypt ? encrypt(result.accessToken) : result.accessToken;
  const storedRefreshToken = result.refreshToken
    ? (canEncrypt ? encrypt(result.refreshToken) : result.refreshToken)
    : null;

  // Upsert: delete existing token for this user+provider, then insert (atomic)
  await db.transaction(async (tx) => {
    await tx
      .delete(musicServiceTokens)
      .where(
        and(
          eq(musicServiceTokens.userId, session.userId),
          eq(musicServiceTokens.provider, provider)
        )
      );

    await tx.insert(musicServiceTokens).values({
      id: randomUUID(),
      userId: session.userId,
      provider,
      accessToken: storedAccessToken,
      refreshToken: storedRefreshToken,
      expiresAt,
      profile: JSON.stringify(profile),
      createdAt: now,
      updatedAt: now,
    });
  });

  return withCors(NextResponse.json({ ok: true, profile }), req);
}
