import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { adminCredits, users } from "@/lib/db/schema";
import { eq, sql, desc } from "drizzle-orm";

const PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = new URL(req.url);
    const offset = parseInt(url.searchParams.get("offset") ?? "0", 10);

    const [{ count: total }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(adminCredits);

    const rows = await db
      .select({
        id: adminCredits.id,
        userId: adminCredits.userId,
        userEmail: users.email,
        userName: users.name,
        adminEmail: adminCredits.adminEmail,
        action: adminCredits.action,
        plan: adminCredits.plan,
        daysGranted: adminCredits.daysGranted,
        note: adminCredits.note,
        createdAt: adminCredits.createdAt,
      })
      .from(adminCredits)
      .leftJoin(users, eq(adminCredits.userId, users.id))
      .orderBy(desc(adminCredits.createdAt))
      .limit(PAGE_SIZE)
      .offset(offset);

    return NextResponse.json({
      activities: rows.map((r) => ({
        ...r,
        createdAt: r.createdAt.toISOString(),
      })),
      total,
      limit: PAGE_SIZE,
      offset,
    });
  } catch (err) {
    console.error("Admin activity error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
