import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { isAdmin as checkAdmin } from "@/lib/auth/admin";

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ isAdmin: false });
    }
    return NextResponse.json({ isAdmin: checkAdmin(session) });
  } catch {
    return NextResponse.json({ isAdmin: false });
  }
}
