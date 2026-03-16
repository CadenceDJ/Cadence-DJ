/**
 * POST /api/auth/logout
 *
 * Revoke a refresh token (desktop app logout).
 * Body: { refreshToken }
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { hashRefreshToken } from "@/lib/auth/jwt";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const { refreshToken } = await req.json();

    if (!refreshToken || typeof refreshToken !== "string") {
      return withCors(
        NextResponse.json({ error: "refreshToken is required" }, { status: 400 }),
        req,
      );
    }

    const tokenHash = hashRefreshToken(refreshToken);

    // Delete the matching refresh token row
    await db.delete(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Logout error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req,
    );
  }
}
