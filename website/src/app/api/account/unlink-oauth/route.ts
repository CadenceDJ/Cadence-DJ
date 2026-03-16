import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { users, oauthAccounts } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";

/**
 * POST — unlink an OAuth provider from the authenticated user's account.
 *
 * Safety rules:
 *  1. User must have a password set (so they can still sign in).
 *  2. The provider must actually be linked to this user.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { provider } = (await req.json()) as { provider?: string };

    if (!provider || typeof provider !== "string") {
      return NextResponse.json({ error: "Provider is required" }, { status: 400 });
    }

    const normalized = provider.toLowerCase().trim();

    // Verify user exists and has a password (lockout prevention)
    const [user] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    if (!user.passwordHash) {
      return NextResponse.json(
        { error: "Set a password before unlinking a sign-in provider." },
        { status: 400 }
      );
    }

    // Find the linked OAuth account
    const [oauth] = await db
      .select({ id: oauthAccounts.id })
      .from(oauthAccounts)
      .where(
        and(
          eq(oauthAccounts.userId, session.userId),
          eq(oauthAccounts.provider, normalized)
        )
      )
      .limit(1);

    if (!oauth) {
      return NextResponse.json({ error: "Provider not linked" }, { status: 404 });
    }

    await db.delete(oauthAccounts).where(eq(oauthAccounts.id, oauth.id));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Unlink OAuth error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
