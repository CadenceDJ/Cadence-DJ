import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { sendTempPasswordEmail } from "@/lib/email/send";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;
    const { tempPassword, sendEmail } = await req.json();

    if (!tempPassword || tempPassword.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    const [user] = await db
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const passwordHash = await bcrypt.hash(tempPassword, 12);
    await db.update(users).set({ passwordHash }).where(eq(users.id, id));

    if (sendEmail) {
      sendTempPasswordEmail(user.email, {
        name: user.name || undefined,
        tempPassword,
      }).catch(() => {});
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin set password error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
