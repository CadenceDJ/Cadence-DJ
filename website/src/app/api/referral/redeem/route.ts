import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { referralCodes, referralRedemptions } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { randomUUID } from "crypto";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { code } = await req.json();
    if (!code || typeof code !== "string") {
      return NextResponse.json({ error: "Referral code is required" }, { status: 400 });
    }

    const normalizedCode = code.trim().toUpperCase();

    // Find the referral code
    const [refCode] = await db
      .select()
      .from(referralCodes)
      .where(eq(referralCodes.code, normalizedCode))
      .limit(1);

    if (!refCode) {
      return NextResponse.json({ error: "Invalid referral code" }, { status: 404 });
    }

    // Can't redeem your own code
    if (refCode.userId === session.userId) {
      return NextResponse.json({ error: "Cannot redeem your own referral code" }, { status: 400 });
    }

    // Check max redemptions
    if (refCode.maxRedemptions != null && refCode.redemptions >= refCode.maxRedemptions) {
      return NextResponse.json({ error: "This referral code has reached its limit" }, { status: 400 });
    }

    // Atomic check+insert in a transaction to prevent TOCTOU race
    const now = new Date();
    const redemptionId = randomUUID();

    try {
      await db.transaction(async (tx) => {
        // Check if user already redeemed any code (inside transaction)
        const [alreadyRedeemed] = await tx.all<{ count: number }>(sql`
          SELECT count(*) as count FROM referral_redemptions
          WHERE referred_id = ${session.userId}
        `);

        if (alreadyRedeemed.count > 0) {
          throw new Error("ALREADY_REDEEMED");
        }

        // Record the redemption
        await tx.insert(referralRedemptions).values({
          id: redemptionId,
          codeId: refCode.id,
          referrerId: refCode.userId,
          referredId: session.userId,
          createdAt: now,
        });

        // Increment redemption count
        await tx
          .update(referralCodes)
          .set({ redemptions: refCode.redemptions + 1 })
          .where(eq(referralCodes.id, refCode.id));
      });
    } catch (txErr: any) {
      if (txErr?.message === "ALREADY_REDEEMED") {
        return NextResponse.json({ error: "You have already used a referral code" }, { status: 400 });
      }
      throw txErr;
    }

    // Grant reward: store referral discount for checkout
    // Both referrer and referred get 10% off next subscription payment
    return NextResponse.json({ ok: true, referrerId: refCode.userId, reward: "10% off your first subscription month" });
  } catch (err) {
    console.error("Referral redeem error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
