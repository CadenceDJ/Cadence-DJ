import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

const VALID_PLANS = ["pro", "max", "friends_family"];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;
    const { plan, periodEndDays } = await req.json();

    if (!plan || !VALID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: `Plan must be one of: ${VALID_PLANS.join(", ")}` },
        { status: 400 }
      );
    }

    // Verify user exists
    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Check for existing subscription
    const [existingSub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    const now = new Date();
    const indefinite = periodEndDays === -1 || periodEndDays === "indefinite";
    const days = indefinite ? 36500 : (periodEndDays && periodEndDays > 0 ? periodEndDays : 365);
    const periodEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    let subscriptionId: string;

    if (existingSub) {
      const isComp = existingSub.stripeSubscriptionId.startsWith("comp_") || existingSub.stripeSubscriptionId.startsWith("fnf_");
      const isPaid = !isComp;

      if (isPaid && existingSub.status === "active") {
        // Don't replace a paid Stripe sub — only extend or change plan
        return NextResponse.json(
          { error: "Cannot grant a comp plan over an active Stripe subscription. Use extend instead." },
          { status: 400 }
        );
      }

      // Clear second device slot if downgrading to a 1-device plan
      const clearDevice2 = plan === "pro" ? { activeDeviceId2: null } : {};

      await db
        .update(subscriptions)
        .set({
          plan,
          status: "active",
          stripeSubscriptionId: isComp
            ? existingSub.stripeSubscriptionId
            : `comp_${randomUUID()}`,
          currentPeriodEnd: periodEnd,
          updatedAt: now,
          ...clearDevice2,
        })
        .where(eq(subscriptions.id, existingSub.id));

      subscriptionId = existingSub.id;
    } else {
      subscriptionId = randomUUID();
      await db.insert(subscriptions).values({
        id: subscriptionId,
        userId: id,
        stripeSubscriptionId: `comp_${randomUUID()}`,
        plan,
        status: "active",
        currentPeriodEnd: periodEnd,
        createdAt: now,
        updatedAt: now,
      });
    }

    // Log admin credit
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      subscriptionId,
      adminEmail: session.email,
      action: "grant",
      plan,
      daysGranted: indefinite ? -1 : days,
      createdAt: now,
    });

    return NextResponse.json({ ok: true, subscriptionId }, { status: existingSub ? 200 : 201 });
  } catch (err) {
    console.error("Admin grant plan error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
