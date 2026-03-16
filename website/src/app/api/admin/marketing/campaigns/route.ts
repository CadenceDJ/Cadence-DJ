import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({ campaigns: [] });
}

export async function POST() {
  return NextResponse.json({ error: "Marketing campaigns have been retired" }, { status: 410 });
}
