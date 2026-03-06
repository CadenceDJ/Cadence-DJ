import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, subscriptions, devices, deviceTransfers } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { stripe } from "@/lib/stripe";
import { del } from "@vercel/blob";

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const userId = session.userId;

    // Cancel any active Stripe subscriptions
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .limit(1);

    if (sub && sub.status === "active") {
      const isReal = !sub.stripeSubscriptionId.startsWith("comp_") && !sub.stripeSubscriptionId.startsWith("fnf_");
      if (isReal) {
        try {
          await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
        } catch {
          // Stripe sub may already be canceled
        }
      }
    }

    // Delete avatar from Vercel Blob if it exists
    const [userRecord] = await db
      .select({ avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (userRecord?.avatarUrl) {
      try {
        await del(userRecord.avatarUrl);
      } catch {
        // Blob cleanup failure should not block account deletion
      }
    }

    // Delete in order: transfers → devices → subscriptions → user (cascade handles sessions, tokens, oauth)
    const userDevices = await db.select({ id: devices.id }).from(devices).where(eq(devices.userId, userId));
    const deviceIds = userDevices.map((d) => d.id);

    if (deviceIds.length > 0) {
      for (const did of deviceIds) {
        await db.delete(deviceTransfers).where(eq(deviceTransfers.fromDeviceId, did));
        await db.delete(deviceTransfers).where(eq(deviceTransfers.toDeviceId, did));
      }
      await db.delete(devices).where(eq(devices.userId, userId));
    }

    if (sub) {
      await db.delete(subscriptions).where(eq(subscriptions.userId, userId));
    }

    // Delete user — cascades auth_sessions, refresh_tokens, password_reset_tokens, oauth_accounts
    await db.delete(users).where(eq(users.id, userId));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Account deletion error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
