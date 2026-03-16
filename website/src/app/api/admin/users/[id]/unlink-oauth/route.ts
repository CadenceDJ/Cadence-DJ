import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { users, oauthAccounts, adminCredits } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id } = await params;
    const { oauthAccountId } = await req.json();

    if (!oauthAccountId) {
      return NextResponse.json({ error: "oauthAccountId is required" }, { status: 400 });
    }

    // Verify user exists and has a password (so they won't be locked out)
    const [user] = await db
      .select({ id: users.id, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, id))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        { error: "Cannot unlink OAuth — user has no password set. Set a temporary password first." },
        { status: 400 }
      );
    }

    // Verify the OAuth account belongs to this user
    const [oauth] = await db
      .select()
      .from(oauthAccounts)
      .where(and(eq(oauthAccounts.id, oauthAccountId), eq(oauthAccounts.userId, id)))
      .limit(1);

    if (!oauth) {
      return NextResponse.json({ error: "OAuth account not found" }, { status: 404 });
    }

    await db.delete(oauthAccounts).where(eq(oauthAccounts.id, oauthAccountId));

    // Audit log
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId: id,
      adminEmail: session.email,
      action: "unlink_oauth",
      note: `Unlinked ${oauth.provider} account`,
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin unlink OAuth error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
