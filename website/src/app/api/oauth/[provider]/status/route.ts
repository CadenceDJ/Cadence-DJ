/**
 * GET /api/oauth/[provider]/status
 *
 * Returns the connection status for a specific music service.
 * Requires Cadence auth (Bearer token).
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { musicServiceTokens } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  const session = await getSession(req);
  if (!session) {
    return withCors(NextResponse.json({ connected: false }), req);
  }

  const [token] = await db
    .select()
    .from(musicServiceTokens)
    .where(
      and(
        eq(musicServiceTokens.userId, session.userId),
        eq(musicServiceTokens.provider, provider)
      )
    )
    .limit(1);

  if (!token) {
    return withCors(NextResponse.json({ connected: false }), req);
  }

  let profile: Record<string, unknown> = {};
  try {
    if (token.profile) profile = JSON.parse(token.profile);
  } catch { /* non-fatal */ }

  return withCors(NextResponse.json({ connected: true, profile }), req);
}
