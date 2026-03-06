import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { stripe } from "@/lib/stripe";

/** GET /api/checkout/session?session_id=xxx — return plan from completed checkout */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const sessionId = req.nextUrl.searchParams.get("session_id");
    if (!sessionId) {
      return NextResponse.json({ error: "session_id required" }, { status: 400 });
    }

    const checkout = await stripe.checkout.sessions.retrieve(sessionId, {
      expand: ["line_items.data.price"],
    });

    // Verify this checkout belongs to the authenticated user
    if (checkout.metadata?.cadence_user_id !== session.userId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const priceId = checkout.line_items?.data?.[0]?.price?.id ?? "";
    const plan =
      priceId === process.env.STRIPE_PRICE_MAX
        ? "max"
        : priceId === process.env.STRIPE_PRICE_PRO
          ? "pro"
          : "pro";

    return NextResponse.json({ plan });
  } catch {
    return NextResponse.json({ plan: null });
  }
}
