import { NextRequest, NextResponse } from "next/server";
import { withCors, handlePreflight } from "@/lib/cors";
import { pricingData } from "@/lib/pricing";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? NextResponse.json(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  return withCors(NextResponse.json(pricingData), req);
}
