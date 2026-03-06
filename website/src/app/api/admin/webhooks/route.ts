import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { webhookEvents } from "@/lib/db/schema";
import { sql, desc } from "drizzle-orm";

const PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const url = new URL(req.url);
    const offset = parseInt(url.searchParams.get("offset") ?? "0", 10);
    const statusFilter = url.searchParams.get("status"); // processed | failed | ignored

    const [{ count: total }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(webhookEvents);

    const whereClause =
      statusFilter && ["processed", "failed", "ignored"].includes(statusFilter)
        ? sql`${webhookEvents.status} = ${statusFilter}`
        : undefined;

    const events = whereClause
      ? await db.select().from(webhookEvents).where(whereClause).orderBy(desc(webhookEvents.createdAt)).limit(PAGE_SIZE).offset(offset)
      : await db.select().from(webhookEvents).orderBy(desc(webhookEvents.createdAt)).limit(PAGE_SIZE).offset(offset);

    // Stats
    const [processed] = await db
      .select({ count: sql<number>`count(*)` })
      .from(webhookEvents)
      .where(sql`${webhookEvents.status} = 'processed'`);
    const [failed] = await db
      .select({ count: sql<number>`count(*)` })
      .from(webhookEvents)
      .where(sql`${webhookEvents.status} = 'failed'`);

    return NextResponse.json({
      events: events.map((e) => ({
        ...e,
        createdAt: e.createdAt.toISOString(),
      })),
      stats: {
        total,
        processed: processed.count,
        failed: failed.count,
      },
      limit: PAGE_SIZE,
      offset,
    });
  } catch (err) {
    console.error("Admin webhooks error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
