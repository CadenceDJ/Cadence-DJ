import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import { deactivateDevice } from "@/lib/licensing/seats";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;

    const [user] = await db.select().from(users).where(eq(users.id, id)).limit(1);
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const result = await deactivateDevice(id);

    // Audit log
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      adminEmail: session.email,
      action: "deactivate_device",
      createdAt: new Date(),
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error("Admin deactivate device error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
