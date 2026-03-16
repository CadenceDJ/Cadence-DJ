import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const body = await req.json();
    const userId = body.userId;

    if (!userId) {
      return NextResponse.json({ error: "userId required" }, { status: 400 });
    }

    const [user] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId));

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    await db
      .update(users)
      .set({
        betaAccess: false,
        betaInviteStatus: "revoked",
      })
      .where(eq(users.id, userId));

    return NextResponse.json({ ok: true, userId, status: "revoked" });
  } catch (err) {
    console.error("Beta revoke error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
