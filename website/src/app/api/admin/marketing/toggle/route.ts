import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const { userId, optIn } = await req.json();

    if (!userId || typeof optIn !== "boolean") {
      return NextResponse.json({ error: "userId and optIn (boolean) required" }, { status: 400 });
    }

    await db
      .update(users)
      .set({ marketingOptIn: optIn })
      .where(eq(users.id, userId));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin marketing toggle error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
