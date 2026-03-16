import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { downloads, users } from "@/lib/db/schema";
import { desc, eq, sql } from "drizzle-orm";

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;
    const url = new URL(req.url);
    const page = Math.max(1, parseInt(url.searchParams.get("page") ?? "1"));
    const limit = 30;
    const offset = (page - 1) * limit;

    // Total download count
    const totalRows = await db
      .select({ value: sql<number>`count(*)` })
      .from(downloads);
    const total = totalRows[0]?.value ?? 0;

    // Unique users who downloaded
    const uniqueRows = await db
      .select({ value: sql<number>`count(distinct user_id)` })
      .from(downloads);
    const uniqueUsers = uniqueRows[0]?.value ?? 0;

    // Downloads per version
    const byVersion = await db
      .select({
        version: downloads.version,
        count: sql<number>`count(*)`,
      })
      .from(downloads)
      .groupBy(downloads.version)
      .orderBy(sql`count(*) desc`);

    // Downloads per platform
    const byPlatform = await db
      .select({
        platform: downloads.platform,
        count: sql<number>`count(*)`,
      })
      .from(downloads)
      .groupBy(downloads.platform)
      .orderBy(sql`count(*) desc`);

    // Recent downloads with user info
    const recent = await db
      .select({
        id: downloads.id,
        version: downloads.version,
        platform: downloads.platform,
        downloadedAt: downloads.downloadedAt,
        userId: downloads.userId,
        userName: users.name,
        userEmail: users.email,
      })
      .from(downloads)
      .leftJoin(users, eq(downloads.userId, users.id))
      .orderBy(desc(downloads.downloadedAt))
      .limit(limit)
      .offset(offset);

    // Downloads last 7 days
    const sevenDaysAgo = Math.floor((Date.now() - 7 * 24 * 60 * 60 * 1000) / 1000);
    const last7Rows = await db
      .select({ value: sql<number>`count(*)` })
      .from(downloads)
      .where(sql`downloaded_at >= ${sevenDaysAgo}`);
    const last7Days = last7Rows[0]?.value ?? 0;

    // Downloads last 24 hours
    const oneDayAgo = Math.floor((Date.now() - 24 * 60 * 60 * 1000) / 1000);
    const last24Rows = await db
      .select({ value: sql<number>`count(*)` })
      .from(downloads)
      .where(sql`downloaded_at >= ${oneDayAgo}`);
    const last24h = last24Rows[0]?.value ?? 0;

    return NextResponse.json({
      total,
      uniqueUsers,
      last24h,
      last7Days,
      byVersion,
      byPlatform,
      recent: recent.map((d) => ({
        ...d,
        downloadedAt: d.downloadedAt instanceof Date
          ? d.downloadedAt.toISOString()
          : d.downloadedAt,
      })),
      pagination: {
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err) {
    console.error("Downloads API error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
