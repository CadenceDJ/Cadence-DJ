import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, subscriptions, refreshTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { stripe } from "@/lib/stripe";

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.userId;

    // ── Require email confirmation in body ──────────────
    let confirmEmail: string | undefined;
    try {
      const body = await req.json();
      confirmEmail = body?.confirmEmail;
    } catch {
      // No body or invalid JSON
    }

    if (
      !confirmEmail ||
      typeof confirmEmail !== "string" ||
      confirmEmail.trim().toLowerCase() !== session.email.toLowerCase()
    ) {
      return NextResponse.json(
        { error: "Please type your email address to confirm deletion." },
        { status: 400 },
      );
    }

    // ── Cancel any active Stripe subscriptions ─────────
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .limit(1);

    if (sub && sub.status === "active") {
      const isReal =
        !sub.stripeSubscriptionId.startsWith("comp_") &&
        !sub.stripeSubscriptionId.startsWith("fnf_");
      if (isReal) {
        try {
          await stripe.subscriptions.cancel(sub.stripeSubscriptionId);
        } catch (stripeErr) {
          // Log but don't block deletion — subscription may already be canceled
          console.error("Stripe cancellation failed during account deletion:", stripeErr);
        }
      }
    }

    // ── Revoke all refresh tokens (sign out all desktop sessions) ──
    await db.delete(refreshTokens).where(eq(refreshTokens.userId, userId));

    // ── Soft-delete: mark account, anonymize email ─────
    const deletedEmail = `deleted_${crypto.randomUUID()}@deleted.local`;
    await db
      .update(users)
      .set({
        deletedAt: new Date(),
        email: deletedEmail,
      })
      .where(eq(users.id, userId));

    return NextResponse.json({
      ok: true,
      message:
        "Your account has been scheduled for deletion. It will be permanently removed in 30 days. Contact hello@cadencedj.com to cancel.",
    });
  } catch (err) {
    console.error("Account deletion error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
