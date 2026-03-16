import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, waitlistEntries, adminCredits } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { sendAdminCreatedAccountEmail } from "@/lib/email/send";

export async function POST(req: NextRequest) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { email, name, tempPassword, sendEmail } = await req.json();

    if (!email || !tempPassword) {
      return NextResponse.json(
        { error: "Email and temporary password are required" },
        { status: 400 }
      );
    }

    const emailNorm = (email as string).toLowerCase().trim();

    if (tempPassword.length < 8) {
      return NextResponse.json(
        { error: "Password must be at least 8 characters" },
        { status: 400 }
      );
    }

    // Check if user already exists
    const [existing] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, emailNorm))
      .limit(1);

    if (existing) {
      return NextResponse.json(
        { error: "A user with this email already exists" },
        { status: 409 }
      );
    }

    const passwordHash = await bcrypt.hash(tempPassword, 12);
    const id = randomUUID();

    await db.insert(users).values({
      id,
      email: emailNorm,
      name: name || null,
      passwordHash,
      marketingOptIn: false,
      createdAt: new Date(),
    });

    // Auto-add to waitlist
    await db
      .insert(waitlistEntries)
      .values({ id: randomUUID(), email: emailNorm, createdAt: new Date() })
      .onConflictDoNothing();

    // Send email notification if requested
    if (sendEmail) {
      sendAdminCreatedAccountEmail(emailNorm, {
        name: name || undefined,
        tempPassword,
      }).catch(() => {});
    }

    // Audit log
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      adminEmail: session.email,
      action: "create_user",
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true, userId: id, email: emailNorm }, { status: 201 });
  } catch (err) {
    console.error("Admin create user error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
