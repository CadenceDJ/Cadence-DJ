import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { transferDevice } from "@/lib/licensing/seats";

export async function POST(req: NextRequest) {
  const session = await getSession(req);
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  if (!body?.device_fingerprint || typeof body.device_fingerprint !== "string") {
    return NextResponse.json({ error: "device_fingerprint required" }, { status: 400 });
  }

  const result = await transferDevice(
    session.userId,
    body.device_fingerprint,
    body.device_name
  );

  if (!result.ok) {
    const status = result.error === "transfer_limit_reached" ? 403 : 409;
    return NextResponse.json(result, { status });
  }

  return NextResponse.json(result);
}
