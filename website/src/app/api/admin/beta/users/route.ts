import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions } from "@/lib/db/schema";
import { eq, like, or, sql } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = new URL(req.url);
    const limit = Math.min(Number(url.searchParams.get("limit") || 50), 200);
    const offset = Number(url.searchParams.get("offset") || 0);
    const search = url.searchParams.get("q") || "";
    const statusFilter = url.searchParams.get("status") || "all";

    let whereConditions;

    if (statusFilter === "all") {
      // Show all signups
      whereConditions = undefined;
    } else if (statusFilter === "interested") {
      whereConditions = eq(users.betaInterest, true);
    } else if (statusFilter === "active") {
      whereConditions = eq(users.betaInviteStatus, "active");
    } else if (statusFilter === "invited") {
      whereConditions = eq(users.betaInviteStatus, "invited");
    } else if (statusFilter === "revoked") {
      whereConditions = eq(users.betaInviteStatus, "revoked");
    } else {
      // Default: show beta + invited + interested
      whereConditions = or(
        eq(users.betaAccess, true),
        eq(users.betaInterest, true),
        eq(users.betaInviteStatus, "invited")
      );
    }

    // Build search filter
    const searchFilter = search
      ? or(
          like(users.email, `%${search}%`),
          like(users.name, `%${search}%`)
        )
      : undefined;

    const combinedWhere = whereConditions && searchFilter
      ? sql`${whereConditions} AND ${searchFilter}`
      : whereConditions || searchFilter;

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        firstName: users.firstName,
        lastName: users.lastName,
        phone: users.phone,
        createdAt: users.createdAt,
        betaAccess: users.betaAccess,
        betaInterest: users.betaInterest,
        betaInviteStatus: users.betaInviteStatus,
        betaInvitedBy: users.betaInvitedBy,
        betaInvitedAt: users.betaInvitedAt,
      })
      .from(users)
      .where(combinedWhere)
      .orderBy(sql`${users.createdAt} DESC`)
      .limit(limit)
      .offset(offset);

    const [totalRow] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(combinedWhere);

    // Get plan info for each user
    const userIds = rows.map((r) => r.id);
    const subs = userIds.length > 0
      ? await db
          .select({
            userId: subscriptions.userId,
            plan: subscriptions.plan,
            status: subscriptions.status,
          })
          .from(subscriptions)
          .where(eq(subscriptions.status, "active"))
      : [];

    const subMap = new Map(subs.map((s) => [s.userId, s]));

    const betaUsers = rows.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name,
      firstName: r.firstName,
      lastName: r.lastName,
      phone: r.phone,
      createdAt: r.createdAt?.toISOString() ?? null,
      betaAccess: r.betaAccess ?? false,
      betaInterest: r.betaInterest ?? false,
      betaInviteStatus: r.betaInviteStatus,
      betaInvitedBy: r.betaInvitedBy,
      betaInvitedAt: r.betaInvitedAt?.toISOString() ?? null,
      plan: subMap.get(r.id)?.plan ?? null,
      subscriptionStatus: subMap.get(r.id)?.status ?? null,
    }));

    return NextResponse.json({
      users: betaUsers,
      total: totalRow.count,
      limit,
      offset,
    });
  } catch (err) {
    console.error("Beta users error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
