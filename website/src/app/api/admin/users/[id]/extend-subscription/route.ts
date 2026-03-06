import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, subscriptions, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { sendCourtesyExtensionEmail } from "@/lib/email/send";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;
    const { days, sendEmail } = await req.json();

    if (!days || typeof days !== "number" || days < 1) {
      return NextResponse.json({ error: "days must be a positive number" }, { status: 400 });
    }

    // Find existing subscription
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, id))
      .limit(1);

    if (!sub) {
      return NextResponse.json({ error: "No subscription found" }, { status: 404 });
    }

    // Extend from current period end (or from now if already expired)
    const base = new Date(Math.max(sub.currentPeriodEnd.getTime(), Date.now()));
    const newEnd = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);

    await db
      .update(subscriptions)
      .set({ currentPeriodEnd: newEnd, status: "active", updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));

    // Send notification email
    if (sendEmail !== false) {
      const [user] = await db
        .select({ email: users.email, name: users.name })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);

      if (user) {
        const planLabel =
          sub.plan === "friends_family"
            ? "Friends & Family"
            : sub.plan === "max"
              ? "Max"
              : "Pro";
        await sendCourtesyExtensionEmail(user.email, {
          name: user.name ?? undefined,
          days,
          plan: planLabel,
        });
      }
    }

    // Log admin credit
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      subscriptionId: sub.id,
      adminEmail: session.email,
      action: "extension",
      plan: sub.plan,
      daysGranted: days,
      createdAt: new Date(),
    });

    return NextResponse.json({
      ok: true,
      newPeriodEnd: newEnd.toISOString(),
    });
  } catch (err) {
    console.error("Admin extend subscription error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
