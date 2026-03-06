import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { stripe } from "@/lib/stripe";
import { db } from "@/lib/db";
import { users, referralRedemptions } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import Stripe from "stripe";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { priceId, plan, interval, promoCode } = await req.json();

    // Resolve price ID: explicit priceId > plan + interval lookup > default to pro monthly
    let resolvedPriceId = priceId;
    if (!resolvedPriceId) {
      const isAnnual = interval === "annual";
      if (plan === "max") {
        resolvedPriceId = isAnnual
          ? process.env.STRIPE_PRICE_MAX_ANNUAL
          : process.env.STRIPE_PRICE_MAX;
      } else {
        resolvedPriceId = isAnnual
          ? process.env.STRIPE_PRICE_PRO_ANNUAL
          : process.env.STRIPE_PRICE_PRO;
      }
    }

    if (!resolvedPriceId) {
      return NextResponse.json(
        { error: "No price ID configured. Set STRIPE_PRICE_PRO env var." },
        { status: 500 }
      );
    }

    // Get or create Stripe customer
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    let customerId = user.stripeCustomerId;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name || undefined,
        metadata: { cadence_user_id: user.id },
      });
      customerId = customer.id;

      await db
        .update(users)
        .set({ stripeCustomerId: customerId })
        .where(eq(users.id, user.id));
    }

    // Build checkout session options
    const sessionOpts: Stripe.Checkout.SessionCreateParams = {
      customer: customerId,
      mode: "subscription",
      line_items: [{ price: resolvedPriceId, quantity: 1 }],
      success_url: `${APP_URL}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${APP_URL}/pricing`,
      metadata: { cadence_user_id: user.id },
    };

    // Check if user has a referral redemption (auto-apply 10% off)
    let hasReferralDiscount = false;
    if (!promoCode) {
      const [referral] = await db
        .select()
        .from(referralRedemptions)
        .where(eq(referralRedemptions.referredId, user.id))
        .limit(1);

      if (referral && process.env.STRIPE_REFERRAL_COUPON) {
        sessionOpts.discounts = [{ coupon: process.env.STRIPE_REFERRAL_COUPON }];
        hasReferralDiscount = true;
      }
    }

    // Apply promo code if provided (overrides referral)
    if (promoCode && typeof promoCode === "string") {
      const promos = await stripe.promotionCodes.list({
        code: promoCode,
        active: true,
        limit: 1,
      });
      if (promos.data.length > 0) {
        sessionOpts.discounts = [{ promotion_code: promos.data[0].id }];
      } else {
        sessionOpts.allow_promotion_codes = true;
      }
    } else if (!hasReferralDiscount) {
      sessionOpts.allow_promotion_codes = true;
    }

    const checkoutSession = await stripe.checkout.sessions.create(sessionOpts);

    return NextResponse.json({ url: checkoutSession.url });
  } catch (err) {
    console.error("Checkout error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
