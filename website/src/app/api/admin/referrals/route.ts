import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { referralCodes, referralRedemptions, users } from "@/lib/db/schema";
import { eq, sql, gte } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Aggregate stats
    const [totalCodes] = await db
      .select({ count: sql<number>`count(*)` })
      .from(referralCodes);

    const [totalRedemptions] = await db
      .select({ count: sql<number>`count(*)` })
      .from(referralRedemptions);

    const [redemptions7d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(referralRedemptions)
      .where(gte(referralRedemptions.createdAt, sevenDaysAgo));

    const [redemptions30d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(referralRedemptions)
      .where(gte(referralRedemptions.createdAt, thirtyDaysAgo));

    // Top referrers (by redemption count)
    const topReferrers = await db
      .select({
        userId: referralCodes.userId,
        code: referralCodes.code,
        redemptions: referralCodes.redemptions,
        maxRedemptions: referralCodes.maxRedemptions,
        createdAt: referralCodes.createdAt,
        userEmail: users.email,
        userName: users.name,
      })
      .from(referralCodes)
      .innerJoin(users, eq(referralCodes.userId, users.id))
      .orderBy(sql`${referralCodes.redemptions} DESC`)
      .limit(20);

    // Recent redemptions (last 25)
    // Need to alias the users table for referrer vs referred joins
    const recentRedemptions = await db
      .select({
        id: referralRedemptions.id,
        codeId: referralRedemptions.codeId,
        referrerId: referralRedemptions.referrerId,
        referredId: referralRedemptions.referredId,
        createdAt: referralRedemptions.createdAt,
      })
      .from(referralRedemptions)
      .orderBy(sql`${referralRedemptions.createdAt} DESC`)
      .limit(25);

    // Batch-fetch user info for redemptions
    const userIds = new Set<string>();
    const codeIds = new Set<string>();
    for (const r of recentRedemptions) {
      userIds.add(r.referrerId);
      userIds.add(r.referredId);
      codeIds.add(r.codeId);
    }

    const userMap = new Map<string, { email: string; name: string | null }>();
    if (userIds.size > 0) {
      const userRows = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(sql`${users.id} IN (${sql.join([...userIds].map((id) => sql`${id}`), sql`, `)})`);
      for (const u of userRows) userMap.set(u.id, { email: u.email, name: u.name });
    }

    const codeMap = new Map<string, string>();
    if (codeIds.size > 0) {
      const codeRows = await db
        .select({ id: referralCodes.id, code: referralCodes.code })
        .from(referralCodes)
        .where(sql`${referralCodes.id} IN (${sql.join([...codeIds].map((id) => sql`${id}`), sql`, `)})`);
      for (const c of codeRows) codeMap.set(c.id, c.code);
    }

    return NextResponse.json({
      stats: {
        totalCodes: totalCodes.count,
        totalRedemptions: totalRedemptions.count,
        redemptions7d: redemptions7d.count,
        redemptions30d: redemptions30d.count,
      },
      codes: topReferrers.map((r) => ({
        userId: r.userId,
        code: r.code,
        redemptions: r.redemptions,
        maxRedemptions: r.maxRedemptions,
        createdAt: r.createdAt.toISOString(),
        userEmail: r.userEmail,
        userName: r.userName,
      })),
      recentRedemptions: recentRedemptions.map((r) => ({
        id: r.id,
        code: codeMap.get(r.codeId) ?? r.codeId,
        referrer: userMap.get(r.referrerId) ?? { email: r.referrerId, name: null },
        referred: userMap.get(r.referredId) ?? { email: r.referredId, name: null },
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("Admin referrals error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
