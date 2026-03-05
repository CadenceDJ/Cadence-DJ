import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";

export interface AuthSession {
  userId: string;
  email: string;
}

/**
 * Extract authenticated user from request.
 *
 * DEV MODE: If CADENCE_DEV_USER_ID is set, bypasses token validation and
 * returns the dev user. In production, replace with real auth (NextAuth, Clerk, etc.).
 */
export async function getSession(req: NextRequest): Promise<AuthSession | null> {
  const devUserId = process.env.CADENCE_DEV_USER_ID;
  if (devUserId) {
    const [user] = await db.select().from(users).where(eq(users.id, devUserId)).limit(1);
    if (user) return { userId: user.id, email: user.email };
    return null;
  }

  const header = req.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;

  const token = header.slice(7);
  // TODO: replace with real token verification (JWT, session lookup, etc.)
  // For now, treat token as a user ID for development
  const [user] = await db.select().from(users).where(eq(users.id, token)).limit(1);
  if (!user) return null;

  return { userId: user.id, email: user.email };
}
