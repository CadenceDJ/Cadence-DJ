import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deactivateDevice } from "@/lib/licensing/seats";

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const result = await deactivateDevice(session.userId);

  if (!result.ok) {
    return NextResponse.json({ error: "no_active_subscription" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
