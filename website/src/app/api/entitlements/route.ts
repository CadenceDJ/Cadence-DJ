import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getEntitlements } from "@/lib/licensing/seats";

export async function GET(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const fingerprint = req.nextUrl.searchParams.get("device_fingerprint") ?? undefined;
  const entitlements = await getEntitlements(session.userId, fingerprint);

  return NextResponse.json(entitlements);
}
