import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, conversionOffers } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";
import { stripe } from "@/lib/stripe";
import { sendConversionOfferEmail } from "@/lib/email/send";
import { randomUUID } from "crypto";

const CRON_SECRET = process.env.CRON_SECRET;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
const COUPON_NAME = "Cadence 15% Off First Month";

export async function GET(req: NextRequest) {
  try {
    // Verify cron secret (Vercel cron or manual trigger)
    const authHeader = req.headers.get("authorization");
    if (!CRON_SECRET || authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Find or create the Stripe coupon
    let couponId: string;
    const existingCoupons = await stripe.coupons.list({ limit: 100 });
    const existing = existingCoupons.data.find(
      (c) => c.name === COUPON_NAME && c.valid
    );

    if (existing) {
      couponId = existing.id;
    } else {
      const coupon = await stripe.coupons.create({
        percent_off: 15,
        duration: "once",
        name: COUPON_NAME,
      });
      couponId = coupon.id;
    }

    // Find likely-to-convert free users:
    // - Account created 3+ days ago
    // - Has at least 1 device (meaning they've used the app)
    // - No active subscription
    // - Not already offered
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    const eligibleUsers = await db.all<{
      id: string;
      email: string;
      name: string | null;
      stripeCustomerId: string | null;
    }>(sql`
      SELECT u.id, u.email, u.name, u.stripe_customer_id as stripeCustomerId
      FROM users u
      WHERE u.created_at <= ${Math.floor(threeDaysAgo.getTime() / 1000)}
        AND EXISTS (SELECT 1 FROM devices d WHERE d.user_id = u.id)
        AND NOT EXISTS (
          SELECT 1 FROM subscriptions s
          WHERE s.user_id = u.id AND s.status = 'active'
        )
        AND NOT EXISTS (
          SELECT 1 FROM conversion_offers co WHERE co.user_id = u.id
        )
      LIMIT 50
    `);

    let sent = 0;
    const errors: string[] = [];

    for (const user of eligibleUsers) {
      try {
        // Ensure Stripe customer exists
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

        // Create unique promotion code
        const code = `CADENCE15-${randomUUID().slice(0, 8).toUpperCase()}`;
        const promoCode = await stripe.promotionCodes.create({
          promotion: { type: "coupon", coupon: couponId },
          code,
          max_redemptions: 1,
          customer: customerId,
          metadata: { cadence_user_id: user.id },
        });

        // Record the offer
        const now = new Date();
        await db.insert(conversionOffers).values({
          id: randomUUID(),
          userId: user.id,
          promoCode: code,
          stripePromoId: promoCode.id,
          stripeCouponId: couponId,
          emailSentAt: now,
          createdAt: now,
        });

        // Send email
        const checkoutUrl = `${APP_URL}/pricing?promo=${encodeURIComponent(code)}`;
        await sendConversionOfferEmail(user.email, {
          name: user.name || undefined,
          promoCode: code,
          checkoutUrl,
        });

        sent++;
      } catch (err) {
        console.error(`Convert funnel error for userId=${user.id}:`, err);
        errors.push(user.id);
      }
    }

    return NextResponse.json({
      ok: true,
      eligible: eligibleUsers.length,
      sent,
      errors: errors.length,
    });
  } catch (err) {
    console.error("Convert funnel cron error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
