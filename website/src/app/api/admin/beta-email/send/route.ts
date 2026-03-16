import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ error: "Beta email sends have been retired" }, { status: 410 });
}
