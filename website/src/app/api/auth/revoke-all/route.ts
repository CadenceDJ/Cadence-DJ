/**
 * POST /api/auth/revoke-all
 *
 * Revoke ALL refresh tokens for the authenticated user.
 * Used for "sign out everywhere" functionality.
 * Requires a valid Bearer access token.
 */
import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(
        NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
        req,
      );
    }

    // Delete all refresh tokens for this user
    const result = await db
      .delete(refreshTokens)
      .where(eq(refreshTokens.userId, session.userId));

    return withCors(
      NextResponse.json({ ok: true, revoked: result.rowsAffected ?? 0 }),
      req,
    );
  } catch (err) {
    console.error("Revoke-all error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req,
    );
  }
}
