import { NextResponse } from "next/server";

export async function PUT() {
  return NextResponse.json({ error: "Beta toggle has been retired" }, { status: 410 });
}
