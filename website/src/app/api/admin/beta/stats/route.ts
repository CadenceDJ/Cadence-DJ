import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq, sql, gte, and } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const [totalSignups] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users);

    const [totalBetaUsers] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.betaAccess, true));

    const [pendingInvites] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.betaInviteStatus, "invited"));

    const [revokedCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.betaInviteStatus, "revoked"));

    const [activeRecent7d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(
        and(
          eq(users.betaAccess, true),
          gte(users.betaInvitedAt, sevenDaysAgo)
        )
      );

    const [betaInterestCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.betaInterest, true));

    return NextResponse.json({
      totalBetaUsers: totalBetaUsers.count,
      pendingInvites: pendingInvites.count,
      revokedCount: revokedCount.count,
      activeRecent7d: activeRecent7d.count,
      betaInterestCount: betaInterestCount.count,
      totalSignups: totalSignups.count,
      planDistribution: {},
    });
  } catch (err) {
    console.error("Beta stats error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
