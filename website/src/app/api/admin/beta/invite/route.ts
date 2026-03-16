import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const body = await req.json();
    const email = (body.email || "").trim().toLowerCase();

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "Valid email required" }, { status: 400 });
    }

    const [existing] = await db
      .select({ id: users.id, betaInviteStatus: users.betaInviteStatus })
      .from(users)
      .where(eq(users.email, email));

    if (existing) {
      if (existing.betaInviteStatus === "active") {
        return NextResponse.json({ error: "User already has beta access" }, { status: 409 });
      }
      await db
        .update(users)
        .set({
          betaInviteStatus: "invited",
          betaInvitedBy: session.email,
          betaInvitedAt: new Date(),
        })
        .where(eq(users.id, existing.id));

      return NextResponse.json({ ok: true, userId: existing.id, status: "invited" });
    }

    // User doesn't exist — create a placeholder
    const { nanoid } = await import("nanoid");
    const id = nanoid();
    await db.insert(users).values({
      id,
      email,
      name: body.name || null,
      betaInviteStatus: "invited",
      betaInvitedBy: session.email,
      betaInvitedAt: new Date(),
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true, userId: id, status: "invited" });
  } catch (err) {
    console.error("Beta invite error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
