import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { registerDevice } from "@/lib/licensing/seats";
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

    const body = await req.json().catch(() => null);
    if (!body?.device_fingerprint || typeof body.device_fingerprint !== "string") {
      return NextResponse.json({ error: "device_fingerprint required" }, { status: 400 });
    }

    const deviceName = typeof body.device_name === "string"
      ? body.device_name.slice(0, 100)
      : undefined;

    const result = await registerDevice(
      session.userId,
      body.device_fingerprint.slice(0, 200),
      deviceName
    );

    if (!result.ok) {
      return withCors(NextResponse.json(result, { status: 409 }), req);
    }

    return withCors(NextResponse.json(result), req);
  } catch (err) {
    console.error("Device register error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
