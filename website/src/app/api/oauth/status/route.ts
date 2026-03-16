/**
 * GET /api/oauth/status
 *
 * Returns connection status for all music services at once.
 * Requires Cadence auth (Bearer token).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { musicServiceTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  const session = await getSession(req);

  const result: Record<string, { connected: boolean; profile?: Record<string, unknown> }> = {
    spotify: { connected: false },
    soundcloud: { connected: false },
    tidal: { connected: false },
    apple: { connected: true }, // Apple Music / iTunes — always available
  };

  if (!session) {
    return withCors(NextResponse.json(result), req);
  }

  const tokens = await db
    .select()
    .from(musicServiceTokens)
    .where(eq(musicServiceTokens.userId, session.userId));

  for (const token of tokens) {
    let profile: Record<string, unknown> = {};
    try {
      if (token.profile) profile = JSON.parse(token.profile);
    } catch { /* non-fatal */ }
    result[token.provider] = { connected: true, profile };
  }

  return withCors(NextResponse.json(result), req);
}
