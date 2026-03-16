import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { transferDevice } from "@/lib/licensing/seats";
import { withCors, handlePreflight } from "@/lib/cors";
import { rateLimit, getClientIp } from "@/lib/rate-limit";

const TRANSFER_RATE_LIMIT = { max: 5, windowSec: 60 } as const;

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
    const rl = rateLimit(`device-transfer:${session.userId}:${ip}`, TRANSFER_RATE_LIMIT);
    if (!rl.success) {
      return withCors(
        NextResponse.json(
          { error: "Too many requests. Please try again later." },
          { status: 429, headers: { "Retry-After": String(Math.ceil((rl.resetAt - Date.now()) / 1000)) } },
        ),
        req,
      );
    }

    const body = await req.json().catch(() => null);
    if (!body?.device_fingerprint || typeof body.device_fingerprint !== "string") {
      return withCors(NextResponse.json({ error: "device_fingerprint required" }, { status: 400 }), req);
    }

    if (!body?.replace_device_id || typeof body.replace_device_id !== "string") {
      return withCors(NextResponse.json({ error: "replace_device_id required" }, { status: 400 }), req);
    }

    const result = await transferDevice(
      session.userId,
      body.device_fingerprint,
      body.replace_device_id,
      body.device_name
    );

    if (!result.ok) {
      const status = result.error === "device_not_owned" ? 403
        : result.error === "transfer_limit_reached" ? 403 : 409;
      return withCors(NextResponse.json(result, { status }), req);
    }

    return withCors(NextResponse.json(result), req);
  } catch (err) {
    console.error("Device transfer error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
