import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq, like, sql, desc } from "drizzle-orm";

const PAGE_SIZE = 30;

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const filter = req.nextUrl.searchParams.get("filter") ?? "all";
    const search = req.nextUrl.searchParams.get("q") ?? "";
    const offset = parseInt(req.nextUrl.searchParams.get("offset") ?? "0", 10);

    const conditions = [];
    if (filter === "opted-in") conditions.push(eq(users.marketingOptIn, true));
    if (filter === "opted-out") conditions.push(eq(users.marketingOptIn, false));
    if (search) conditions.push(like(users.email, `%${search}%`));

    const where = conditions.length > 0
      ? sql`${sql.join(conditions, sql` AND `)}`
      : undefined;

    const [countResult] = await db
      .select({ count: sql<number>`count(*)` })
      .from(users)
      .where(where);

    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        name: users.name,
        phone: users.phone,
        marketingOptIn: users.marketingOptIn,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(where)
      .orderBy(desc(users.createdAt))
      .limit(PAGE_SIZE)
      .offset(offset);

    return NextResponse.json({
      users: rows.map((u) => ({
        ...u,
        createdAt: u.createdAt.toISOString(),
      })),
      total: countResult.count,
      limit: PAGE_SIZE,
      offset,
    });
  } catch (err) {
    console.error("Admin marketing list error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
