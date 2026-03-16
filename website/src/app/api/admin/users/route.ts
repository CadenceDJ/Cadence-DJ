import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions } from "@/lib/db/schema";
import { like, eq, and, isNull, isNotNull, sql, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = req.nextUrl;
    const q = url.searchParams.get("q")?.toLowerCase().trim() ?? "";
    const statusFilter = url.searchParams.get("status") ?? "";
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50", 10), 100);
    const offset = parseInt(url.searchParams.get("offset") ?? "0", 10);

    // Build filter conditions
    const conditions = [];
    if (q) conditions.push(like(users.email, `%${q}%`));
    if (statusFilter === "free") conditions.push(isNull(subscriptions.status));
    else if (statusFilter === "active") conditions.push(eq(subscriptions.status, "active"));
    else if (statusFilter === "canceled") conditions.push(eq(subscriptions.status, "canceled"));
    else if (statusFilter === "beta") conditions.push(eq(users.betaAccess, true));

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Build query
    const baseSelect = {
      id: users.id,
      email: users.email,
      name: users.name,
      createdAt: users.createdAt,
      stripeCustomerId: users.stripeCustomerId,
      subscriptionStatus: subscriptions.status,
      subscriptionPlan: subscriptions.plan,
      currentPeriodEnd: subscriptions.currentPeriodEnd,
      betaAccess: users.betaAccess,
    };

    const baseQuery = db
      .select(baseSelect)
      .from(users)
      .leftJoin(subscriptions, sql`${subscriptions.userId} = ${users.id}`)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset);

    const rows = whereClause
      ? await baseQuery.where(whereClause)
      : await baseQuery;

    // Get total count (with same filters)
    const countBase = db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .leftJoin(subscriptions, sql`${subscriptions.userId} = ${users.id}`);

    const [{ count }] = whereClause
      ? await countBase.where(whereClause)
      : await countBase;

    return NextResponse.json({
      users: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        createdAt: r.createdAt?.toISOString() ?? null,
        stripeCustomerId: r.stripeCustomerId,
        subscriptionStatus: r.subscriptionStatus ?? null,
        subscriptionPlan: r.subscriptionPlan ?? null,
        currentPeriodEnd: r.currentPeriodEnd?.toISOString() ?? null,
        betaAccess: r.betaAccess ?? false,
      })),
      total: count,
      limit,
      offset,
    });
  } catch (err) {
    console.error("Admin users list error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
