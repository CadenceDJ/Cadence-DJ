import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, waitlistEntries, devices, conversionOffers, referralRedemptions } from "@/lib/db/schema";
import { eq, gte, sql, and } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const now = new Date();
    const sevenDaysAgo = new Date(now);
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const fourteenDaysAgo = new Date(now);
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);
    const thirtyDaysAgo = new Date(now);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const sixtyDaysAgo = new Date(now);
    sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

    // Core counts
    const [totalUsers] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users);

    const [activeSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(eq(subscriptions.status, "active"));

    const [totalWaitlist] = await db
      .select({ count: sql<number>`count(*)` })
      .from(waitlistEntries);

    const [newUsers7d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(gte(users.createdAt, sevenDaysAgo));

    const [newUsers30d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(gte(users.createdAt, thirtyDaysAgo));

    // Previous period comparisons for trend indicators
    const [newUsersPrev7d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(and(gte(users.createdAt, fourteenDaysAgo), sql`${users.createdAt} < ${sevenDaysAgo}`));

    const [newUsersPrev30d] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(and(gte(users.createdAt, sixtyDaysAgo), sql`${users.createdAt} < ${thirtyDaysAgo}`));

    const [marketingOptIns] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(eq(users.marketingOptIn, true));

    // Subscription breakdown by plan
    const [proSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(and(eq(subscriptions.status, "active"), eq(subscriptions.plan, "pro")));

    const [maxSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(and(eq(subscriptions.status, "active"), eq(subscriptions.plan, "max")));

    const [fnfSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(and(eq(subscriptions.status, "active"), eq(subscriptions.plan, "friends_family")));

    const [canceledSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(eq(subscriptions.status, "canceled"));

    // Complimentary subs (comp_ or fnf_ prefix)
    const [compSubs] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.status, "active"),
          sql`(${subscriptions.stripeSubscriptionId} LIKE 'comp_%' OR ${subscriptions.stripeSubscriptionId} LIKE 'fnf_%')`
        )
      );

    // Paid subs = active - comp
    const paidSubs = activeSubs.count - compSubs.count;

    // Device stats
    const [totalDevices] = await db
      .select({ count: sql<number>`count(*)` })
      .from(devices);

    // Active devices (devices that are currently in a subscription slot)
    const [activeDevices] = await db
      .select({ count: sql<number>`count(*)` })
      .from(subscriptions)
      .where(
        and(
          eq(subscriptions.status, "active"),
          sql`${subscriptions.activeDeviceId} IS NOT NULL`
        )
      );

    // Free users (users with no active subscription)
    const freeUsers = totalUsers.count - activeSubs.count;

    // Conversion funnel stats (tables may not exist yet)
    let offersSentCount = 0;
    let offersRedeemedCount = 0;
    let totalReferralsCount = 0;
    try {
      const [offersSent] = await db
        .select({ count: sql<number>`count(*)` })
        .from(conversionOffers);
      offersSentCount = offersSent.count;
      const [offersRedeemed] = await db
        .select({ count: sql<number>`count(*)` })
        .from(conversionOffers)
        .where(sql`${conversionOffers.redeemedAt} IS NOT NULL`);
      offersRedeemedCount = offersRedeemed.count;
    } catch {}
    try {
      const [totalReferrals] = await db
        .select({ count: sql<number>`count(*)` })
        .from(referralRedemptions);
      totalReferralsCount = totalReferrals.count;
    } catch {}

    // Recent signups (last 5)
    const recentSignups = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(sql`${users.createdAt} DESC`)
      .limit(5);

    return NextResponse.json({
      totalUsers: totalUsers.count,
      activeSubscriptions: activeSubs.count,
      waitlistEntries: totalWaitlist.count,
      newUsersLast7Days: newUsers7d.count,
      newUsersLast30Days: newUsers30d.count,
      newUsersPrev7Days: newUsersPrev7d.count,
      newUsersPrev30Days: newUsersPrev30d.count,
      marketingOptIns: marketingOptIns.count,
      freeUsers,
      plans: {
        pro: proSubs.count,
        max: maxSubs.count,
        friendsFamily: fnfSubs.count,
      },
      subscriptions: {
        active: activeSubs.count,
        canceled: canceledSubs.count,
        paid: paidSubs,
        complimentary: compSubs.count,
      },
      devices: {
        total: totalDevices.count,
        active: activeDevices.count,
      },
      conversionFunnel: {
        offersSent: offersSentCount,
        offersRedeemed: offersRedeemedCount,
      },
      referrals: totalReferralsCount,
      recentSignups: recentSignups.map((u) => ({
        id: u.id,
        email: u.email,
        name: u.name,
        createdAt: u.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("Admin stats error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
