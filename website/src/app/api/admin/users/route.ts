import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions } from "@/lib/db/schema";
import { like, sql, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = req.nextUrl;
    const q = url.searchParams.get("q")?.toLowerCase().trim() ?? "";
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50", 10), 100);
    const offset = parseInt(url.searchParams.get("offset") ?? "0", 10);

    // Build query with optional email search
    const baseQuery = db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        createdAt: users.createdAt,
        stripeCustomerId: users.stripeCustomerId,
        subscriptionStatus: subscriptions.status,
        currentPeriodEnd: subscriptions.currentPeriodEnd,
      })
      .from(users)
      .leftJoin(subscriptions, sql`${subscriptions.userId} = ${users.id}`)
      .orderBy(desc(users.createdAt))
      .limit(limit)
      .offset(offset);

    const rows = q
      ? await baseQuery.where(like(users.email, `%${q}%`))
      : await baseQuery;

    // Get total count
    const countQuery = q
      ? db.select({ count: sql<number>`count(*)` }).from(users).where(like(users.email, `%${q}%`))
      : db.select({ count: sql<number>`count(*)` }).from(users);

    const [{ count }] = await countQuery;

    return NextResponse.json({
      users: rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        createdAt: r.createdAt?.toISOString() ?? null,
        stripeCustomerId: r.stripeCustomerId,
        subscriptionStatus: r.subscriptionStatus ?? null,
        currentPeriodEnd: r.currentPeriodEnd?.toISOString() ?? null,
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
