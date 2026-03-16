/**
 * DELETE /api/oauth/[provider]
 *
 * Disconnects a music service by deleting stored tokens.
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

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider } = await params;
  const session = await getSession(req);
  if (!session) {
    return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
  }

  await db
    .delete(musicServiceTokens)
    .where(
      and(
        eq(musicServiceTokens.userId, session.userId),
        eq(musicServiceTokens.provider, provider)
      )
    );

  return withCors(NextResponse.json({ ok: true }), req);
}
