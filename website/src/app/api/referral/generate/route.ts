import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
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

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Check if user already has a referral code
    const [existing] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.userId, session.userId))
      .limit(1);

    if (existing) {
      return NextResponse.json({
        code: existing.code,
        redemptions: existing.redemptions,
        maxRedemptions: existing.maxRedemptions,
      });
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

    return NextResponse.json({ code, redemptions: 0, maxRedemptions: null });
  } catch (err) {
    console.error("Referral generate error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [existing] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.userId, session.userId))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ code: null });
    }

    return NextResponse.json({
      code: existing.code,
      redemptions: existing.redemptions,
      maxRedemptions: existing.maxRedemptions,
    });
  } catch (err) {
    console.error("Referral get error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
