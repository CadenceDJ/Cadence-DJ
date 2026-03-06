import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { waitlistEntries } from "@/lib/db/schema";
import { like, sql, desc } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = req.nextUrl;
    const q = url.searchParams.get("q")?.toLowerCase().trim() ?? "";
    const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "50", 10), 100);
    const offset = parseInt(url.searchParams.get("offset") ?? "0", 10);

    const baseQuery = db
      .select()
      .from(waitlistEntries)
      .orderBy(desc(waitlistEntries.createdAt))
      .limit(limit)
      .offset(offset);

    const rows = q
      ? await baseQuery.where(like(waitlistEntries.email, `%${q}%`))
      : await baseQuery;

    const countQuery = q
      ? db.select({ count: sql<number>`count(*)` }).from(waitlistEntries).where(like(waitlistEntries.email, `%${q}%`))
      : db.select({ count: sql<number>`count(*)` }).from(waitlistEntries);

    const [{ count }] = await countQuery;

    return NextResponse.json({
      entries: rows.map((r) => ({
        id: r.id,
        email: r.email,
        createdAt: r.createdAt.toISOString(),
      })),
      total: count,
      limit,
      offset,
    });
  } catch (err) {
    console.error("Admin waitlist error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
