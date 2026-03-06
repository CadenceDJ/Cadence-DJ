import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { devices, subscriptions, deviceTransfers } from "@/lib/db/schema";
import { eq, and, gte, sql } from "drizzle-orm";
import { withCors, handlePreflight } from "@/lib/cors";

const TRANSFER_LIMIT = 2;
const ROLLING_WINDOW_DAYS = 365;

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "unauthorized" }, { status: 401 }), req);
    }

    const userId = session.userId;

    // Get subscription — pick highest-tier if multiple active subs exist
    const TIER: Record<string, number> = { free: 0, pro: 1, max: 2, friends_family: 2 };
    const activeSubs = await db
      .select()
      .from(subscriptions)
      .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, "active")));
    activeSubs.sort((a, b) => (TIER[b.plan ?? "free"] ?? 0) - (TIER[a.plan ?? "free"] ?? 0));
    const sub = activeSubs[0] ?? null;

    if (!sub) {
      return NextResponse.json({ subscription: null, devices: [], transfers: { used: 0, limit: TRANSFER_LIMIT, remaining: TRANSFER_LIMIT } });
    }

    // Get all user devices
    const userDevices = await db
      .select()
      .from(devices)
      .where(eq(devices.userId, userId));

    // Determine active device IDs
    const activeIds: string[] = [];
    if (sub.activeDeviceId) activeIds.push(sub.activeDeviceId);
    if (sub.activeDeviceId2) activeIds.push(sub.activeDeviceId2);

    // Get transfer count in rolling window
    const windowStart = new Date();
    windowStart.setDate(windowStart.getDate() - ROLLING_WINDOW_DAYS);

    const [transferCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(deviceTransfers)
      .where(
        and(
          eq(deviceTransfers.subscriptionId, sub.id),
          gte(deviceTransfers.createdAt, windowStart)
        )
      );

    const transfersUsed = transferCount?.count ?? 0;

    // Get max devices for plan
    const maxDevices = sub.plan === "pro" ? 1 : sub.plan === "max" || sub.plan === "friends_family" ? 2 : 0;

    const windowEnd = new Date();
    windowEnd.setDate(windowEnd.getDate() + ROLLING_WINDOW_DAYS);

    return withCors(NextResponse.json({
      subscription: {
        id: sub.id,
        plan: sub.plan === "friends_family" ? "max" : sub.plan,
        status: sub.status,
        currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
      },
      devices: userDevices.map((d) => ({
        id: d.id,
        name: d.deviceName,
        fingerprint: d.deviceFingerprint,
        isActive: activeIds.includes(d.id),
        lastSeenAt: d.lastSeenAt.toISOString(),
        createdAt: d.createdAt.toISOString(),
      })),
      activeDeviceIds: activeIds,
      maxDevices,
      transfers: {
        used: transfersUsed,
        limit: TRANSFER_LIMIT,
        remaining: Math.max(0, TRANSFER_LIMIT - transfersUsed),
        windowResetDate: windowEnd.toISOString(),
      },
    }), req);
  } catch (err) {
    console.error("Account devices error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
