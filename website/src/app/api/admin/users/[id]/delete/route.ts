import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, devices, deviceTransfers } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { stripe } from "@/lib/stripe";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;

    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Cancel any active Stripe subscriptions
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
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

    // Delete in order: transfers → devices → subscriptions → user (cascade handles sessions, tokens, oauth)
    const userDevices = await db.select({ id: devices.id }).from(devices).where(eq(devices.userId, id));
    const deviceIds = userDevices.map((d) => d.id);

    if (deviceIds.length > 0) {
      for (const did of deviceIds) {
        await db.delete(deviceTransfers).where(eq(deviceTransfers.fromDeviceId, did));
        await db.delete(deviceTransfers).where(eq(deviceTransfers.toDeviceId, did));
      }
      await db.delete(devices).where(eq(devices.userId, id));
    }

    if (sub) {
      await db.delete(subscriptions).where(eq(subscriptions.userId, id));
    }

    // Delete user — cascades auth_sessions, refresh_tokens, password_reset_tokens, oauth_accounts
    await db.delete(users).where(eq(users.id, id));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin delete user error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
