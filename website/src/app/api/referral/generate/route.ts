import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { db } from "@/lib/db";
import { referralCodes } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

function generateCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "CDJ-";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    // Check if user already has a referral code
    const [existing] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.userId, session.userId))
      .limit(1);

    if (existing) {
      return withCors(NextResponse.json({
        code: existing.code,
        redemptions: existing.redemptions,
        maxRedemptions: existing.maxRedemptions,
      }), req);
    }

    // Generate a unique code
    let code = generateCode();
    let attempts = 0;
    while (attempts < 5) {
      const [dup] = await db
        .select()
        .from(referralCodes)
        .where(eq(referralCodes.code, code))
        .limit(1);
      if (!dup) break;
      code = generateCode();
      attempts++;
    }

    const now = new Date();
    await db.insert(referralCodes).values({
      id: randomUUID(),
      userId: session.userId,
      code,
      redemptions: 0,
      maxRedemptions: null, // unlimited
      createdAt: now,
    });

    return withCors(NextResponse.json({ code, redemptions: 0, maxRedemptions: null }), req);
  } catch (err) {
    console.error("Referral generate error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const [existing] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.userId, session.userId))
      .limit(1);

    if (!existing) {
      return withCors(NextResponse.json({ code: null }), req);
    }

    return withCors(NextResponse.json({
      code: existing.code,
      redemptions: existing.redemptions,
      maxRedemptions: existing.maxRedemptions,
    }), req);
  } catch (err) {
    console.error("Referral get error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
