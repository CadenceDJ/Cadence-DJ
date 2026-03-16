import { NextRequest, NextResponse } from "next/server";
import { handlePreflight } from "@/lib/cors";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST() {
  return NextResponse.json({ error: "Analytics events are no longer collected" }, { status: 410 });
}
