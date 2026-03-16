import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { stripe } from "@/lib/stripe";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;

    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    if (!sub) {
      return NextResponse.json({ error: "No subscription found" }, { status: 404 });
    }

    if (sub.status === "canceled") {
      return NextResponse.json({ error: "Subscription already canceled" }, { status: 400 });
    }

    // Comp/F&F subs aren't in Stripe — use revoke-plan instead
    if (sub.stripeSubscriptionId.startsWith("comp_") || sub.stripeSubscriptionId.startsWith("fnf_")) {
      return NextResponse.json(
        { error: "This is a complimentary subscription. Use Revoke instead." },
        { status: 400 }
      );
    }

    // Cancel via Stripe — webhook will update DB
    await stripe.subscriptions.cancel(sub.stripeSubscriptionId);

    // Audit log
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      adminEmail: session.email,
      action: "cancel_subscription",
      subscriptionId: sub.id,
      plan: sub.plan,
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin cancel subscription error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
