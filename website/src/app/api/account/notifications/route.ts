import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { notificationPreferences } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

const DEFAULTS = {
  marketingEmails: true,
  productUpdates: true,
  securityAlerts: true,
};

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, session.userId))
      .limit(1);

    if (!prefs) {
      return NextResponse.json(DEFAULTS);
    }

    return NextResponse.json({
      marketingEmails: prefs.marketingEmails ?? true,
      productUpdates: prefs.productUpdates ?? true,
      securityAlerts: prefs.securityAlerts ?? true,
    });
  } catch (err) {
    console.error("Notification prefs GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
      return NextResponse.json({ error: "No valid preferences provided" }, { status: 400 });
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

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Notification prefs PUT error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
