import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { deactivateDevice } from "@/lib/licensing/seats";
import { withCors, handlePreflight } from "@/lib/cors";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const DEVICE_RATE_LIMIT = { max: 10, windowSec: 60 } as const;

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const ip = getClientIp(req);
    const rl = rateLimit(`device-deactivate:${session.userId}:${ip}`, DEVICE_RATE_LIMIT);
    if (!rl.success) {
      return withCors(
        NextResponse.json(
          { error: "Too many requests. Please try again later." },
          { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } },
        ),
        req,
      );
    }

    const body = await req.json().catch(() => ({}));

    // Require explicit device_id — don't allow silent all-deactivate
    if (!body?.device_id || typeof body.device_id !== "string") {
      return withCors(
        NextResponse.json({ error: "device_id is required" }, { status: 400 }),
        req,
      );
    }

    const result = await deactivateDevice(session.userId, body.device_id);

    if (!result.ok) {
      return withCors(
        NextResponse.json(
          { error: "Device not found or not owned by your account" },
          { status: 403 },
        ),
        req,
      );
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Device deactivate error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
