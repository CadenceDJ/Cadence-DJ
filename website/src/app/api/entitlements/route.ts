import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getEntitlements, getFeaturesForPlan } from "@/lib/licensing/seats";
import { signEntitlementToken } from "@/lib/auth/jwt";
import { isAdmin } from "@/lib/auth/admin";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "unauthorized" }, { status: 401 }), req);
    }

    const fingerprint = req.nextUrl.searchParams.get("device_fingerprint") ?? undefined;
    const entitlements = await getEntitlements(session.userId, fingerprint);

    console.log(`[entitlements] userId=${session.userId} email=${session.email} rawPlan=${entitlements.plan} hasSub=${!!entitlements.subscription} subStatus=${entitlements.subscription?.status ?? "none"} fp=${fingerprint ?? "none"}`);

    // Admin override: always return Max entitlements
    const admin = isAdmin(session);
    // Friends & Family has the same features as Max — show "max" to the client
    const publicPlan = entitlements.plan === "friends_family" ? "max" : entitlements.plan;
    const plan = admin ? "max" : publicPlan;
    const features = admin ? getFeaturesForPlan("max") : entitlements.features;

    // Sign the entitlements so the desktop app can verify authenticity
    const entitlementToken = await signEntitlementToken({
      plan,
      features,
      sub: session.userId,
      fp: fingerprint ?? null,
      seat: entitlements.seat ? {
        active: entitlements.seat.isThisDeviceActive,
        ids: entitlements.seat.activeDeviceIds,
      } : null,
    });

    return withCors(NextResponse.json({ ...entitlements, plan, features, entitlementToken, isAdmin: admin || undefined }), req);
  } catch (err) {
    console.error("Entitlements error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
