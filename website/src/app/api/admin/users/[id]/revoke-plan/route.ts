import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { subscriptions, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;

    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    if (!sub) {
      return NextResponse.json({ error: "No subscription found" }, { status: 404 });
    }

    if (!sub.stripeSubscriptionId.startsWith("comp_") && !sub.stripeSubscriptionId.startsWith("fnf_")) {
      return NextResponse.json(
        { error: "Cannot revoke a Stripe subscription from here. Use Stripe dashboard." },
        { status: 400 }
      );
    }

    await db
      .update(subscriptions)
      .set({ status: "canceled", activeDeviceId: null, activeDeviceId2: null, updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));

    // Log admin credit
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      subscriptionId: sub.id,
      adminEmail: session.email,
      action: "revoke",
      plan: sub.plan,
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin revoke plan error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
