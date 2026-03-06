import { NextRequest, NextResponse } from "next/server";
import { stripe, STRIPE_WEBHOOK_SECRET } from "@/lib/stripe";
import { db } from "@/lib/db";
import { subscriptions, users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import type Stripe from "stripe";

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get("stripe-signature");

  if (!sig || !STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "missing signature or webhook secret" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    const message = err instanceof Error ? err.message : "unknown error";
    console.error("Stripe webhook signature verification failed:", message);
    return NextResponse.json({ error: "invalid signature" }, { status: 400 });
  }

  switch (event.type) {
    case "customer.subscription.created":
    case "customer.subscription.updated": {
      const sub = event.data.object as Stripe.Subscription;
      await upsertSubscription(sub);
      break;
    }
    case "customer.subscription.deleted": {
      const sub = event.data.object as Stripe.Subscription;
      await db
        .update(subscriptions)
        .set({
          status: "canceled",
          activeDeviceId: null,
          activeDeviceId2: null,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.stripeSubscriptionId, sub.id));
      break;
    }
    default:
      // Unhandled event type — ignore
      break;
  }

  return NextResponse.json({ received: true });
}

async function upsertSubscription(sub: Stripe.Subscription) {
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const now = new Date();

  // Find the user by Stripe customer ID
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.stripeCustomerId, customerId))
    .limit(1);

  if (!user) {
    console.error("No user found for Stripe customer:", customerId);
    return;
  }

  const status = mapStripeStatus(sub.status);
  // In Stripe 2026+ API, current_period_end lives on subscription items
  const firstItem = sub.items?.data?.[0];
  const periodEndUnix = firstItem?.current_period_end ?? Math.floor(Date.now() / 1000) + 30 * 86400;
  const periodEnd = new Date(periodEndUnix * 1000);

  const [existing] = await db
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.stripeSubscriptionId, sub.id))
    .limit(1);

  // Derive plan from Stripe price ID
  const priceId = firstItem?.price?.id ?? "";
  const plan = mapPriceToPlan(priceId);

  if (existing) {
    await db
      .update(subscriptions)
      .set({ status, plan, currentPeriodEnd: periodEnd, updatedAt: now })
      .where(eq(subscriptions.id, existing.id));
  } else {
    await db.insert(subscriptions).values({
      id: crypto.randomUUID().replace(/-/g, "").slice(0, 20),
      userId: user.id,
      stripeSubscriptionId: sub.id,
      plan,
      status,
      currentPeriodEnd: periodEnd,
      activeDeviceId: null,
      activeDeviceId2: null,
      createdAt: now,
      updatedAt: now,
    });
  }
}

function mapPriceToPlan(priceId: string): "free" | "pro" | "max" {
  const STRIPE_PRICE_PRO = process.env.STRIPE_PRICE_PRO ?? "";
  const STRIPE_PRICE_MAX = process.env.STRIPE_PRICE_MAX ?? "";

  if (priceId === STRIPE_PRICE_MAX) return "max";
  if (priceId === STRIPE_PRICE_PRO) return "pro";
  // Default to pro for unknown price IDs (safer than free)
  return "pro";
}

function mapStripeStatus(
  s: Stripe.Subscription.Status
): "active" | "canceled" | "past_due" | "incomplete" | "trialing" | "unpaid" {
  switch (s) {
    case "active": return "active";
    case "canceled": return "canceled";
    case "past_due": return "past_due";
    case "incomplete": return "incomplete";
    case "incomplete_expired": return "incomplete";
    case "trialing": return "trialing";
    case "unpaid": return "unpaid";
    case "paused": return "active"; // treat paused as active for seat purposes
    default: return "active";
  }
}
