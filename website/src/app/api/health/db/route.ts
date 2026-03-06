import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sql } from "drizzle-orm";

export async function GET() {
  try {
    await db.select({ one: sql<number>`1` }).from(sql`(SELECT 1)`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("DB health check failed:", err);
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
