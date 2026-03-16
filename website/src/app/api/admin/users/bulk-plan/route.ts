import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, adminCredits } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";
import { randomUUID } from "crypto";

const VALID_PLANS = ["pro", "max", "friends_family"];

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { userIds, plan, periodEndDays } = await req.json();

    if (!Array.isArray(userIds) || userIds.length === 0) {
      return NextResponse.json({ error: "userIds must be a non-empty array" }, { status: 400 });
    }

    if (userIds.length > 100) {
      return NextResponse.json({ error: "Maximum 100 users per bulk operation" }, { status: 400 });
    }

    if (!plan || !VALID_PLANS.includes(plan)) {
      return NextResponse.json(
        { error: `Plan must be one of: ${VALID_PLANS.join(", ")}` },
        { status: 400 }
      );
    }

    // Verify all users exist
    const existingUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(inArray(users.id, userIds));

    const existingIds = new Set(existingUsers.map((u) => u.id));
    const missingIds = userIds.filter((id: string) => !existingIds.has(id));
    if (missingIds.length > 0) {
      return NextResponse.json(
        { error: `Users not found: ${missingIds.length}` },
        { status: 404 }
      );
    }

    const now = new Date();
    const indefinite = periodEndDays === -1 || periodEndDays === "indefinite";
    const days = indefinite ? 36500 : (periodEndDays && periodEndDays > 0 ? periodEndDays : 365);
    const periodEnd = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);

    const results: { userId: string; status: "granted" | "skipped"; reason?: string }[] = [];

    for (const userId of userIds) {
      const [existingSub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, userId))
        .limit(1);

      if (existingSub) {
        const isComp =
          existingSub.stripeSubscriptionId.startsWith("comp_") ||
          existingSub.stripeSubscriptionId.startsWith("fnf_");
        const isPaid = !isComp;

        if (isPaid && existingSub.status === "active") {
          results.push({ userId, status: "skipped", reason: "Active Stripe subscription" });
          continue;
        }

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

        await db.insert(adminCredits).values({
          id: randomUUID(),
          userId,
          subscriptionId: existingSub.id,
          adminEmail: session.email,
          action: "grant",
          plan,
          daysGranted: indefinite ? -1 : days,
          note: "Bulk plan change",
          createdAt: now,
        });

        results.push({ userId, status: "granted" });
      } else {
        const subscriptionId = randomUUID();
        await db.insert(subscriptions).values({
          id: subscriptionId,
          userId,
          stripeSubscriptionId: `comp_${randomUUID()}`,
          plan,
          status: "active",
          currentPeriodEnd: periodEnd,
          createdAt: now,
          updatedAt: now,
        });

        await db.insert(adminCredits).values({
          id: randomUUID(),
          userId,
          subscriptionId,
          adminEmail: session.email,
          action: "grant",
          plan,
          daysGranted: indefinite ? -1 : days,
          note: "Bulk plan change",
          createdAt: now,
        });

        results.push({ userId, status: "granted" });
      }
    }

    const granted = results.filter((r) => r.status === "granted").length;
    const skipped = results.filter((r) => r.status === "skipped").length;

    return NextResponse.json({ ok: true, granted, skipped, results });
  } catch (err) {
    console.error("Admin bulk plan error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
