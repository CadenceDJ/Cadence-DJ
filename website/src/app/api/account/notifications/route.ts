import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { db } from "@/lib/db";
import { notificationPreferences } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

const DEFAULTS = {
  marketingEmails: true,
  productUpdates: true,
  securityAlerts: true,
};

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, session.userId))
      .limit(1);

    if (!prefs) {
      return withCors(NextResponse.json(DEFAULTS), req);
    }

    return withCors(NextResponse.json({
      marketingEmails: prefs.marketingEmails ?? true,
      productUpdates: prefs.productUpdates ?? true,
      securityAlerts: prefs.securityAlerts ?? true,
    }), req);
  } catch (err) {
    console.error("Notification prefs GET error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const body = await req.json();
    const updates = {
      marketingEmails: typeof body.marketingEmails === "boolean" ? body.marketingEmails : undefined,
      productUpdates: typeof body.productUpdates === "boolean" ? body.productUpdates : undefined,
      securityAlerts: typeof body.securityAlerts === "boolean" ? body.securityAlerts : undefined,
    };

    // Remove undefined values
    const cleanUpdates = Object.fromEntries(
      Object.entries(updates).filter(([, v]) => v !== undefined)
    );

    if (Object.keys(cleanUpdates).length === 0) {
      return withCors(NextResponse.json({ error: "No valid preferences provided" }, { status: 400 }), req);
    }

    const [existing] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, session.userId))
      .limit(1);

    const now = new Date();

    if (existing) {
      await db
        .update(notificationPreferences)
        .set({ ...cleanUpdates, updatedAt: now })
        .where(eq(notificationPreferences.userId, session.userId));
    } else {
      await db.insert(notificationPreferences).values({
        id: randomUUID(),
        userId: session.userId,
        ...DEFAULTS,
        ...cleanUpdates,
        updatedAt: now,
      });
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Notification prefs PUT error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
