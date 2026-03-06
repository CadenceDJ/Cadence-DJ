import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deactivateDevice } from "@/lib/licensing/seats";
import { withCors, handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "unauthorized" }, { status: 401 }), req);
    }

    const body = await req.json().catch(() => ({}));
    const result = await deactivateDevice(session.userId, body?.device_id);

    if (!result.ok) {
      return withCors(NextResponse.json({ error: "no_active_subscription" }, { status: 404 }), req);
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Device deactivate error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
