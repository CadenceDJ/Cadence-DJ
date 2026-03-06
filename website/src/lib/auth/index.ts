import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { verifyAccessToken } from "./jwt";
import { auth } from "./nextauth";

export interface AuthSession {
  userId: string;
  email: string;
}

/**
 * Extract authenticated user from request.
 *
 * Priority:
 * 1. DEV MODE: CADENCE_DEV_USER_ID bypass
 * 2. Bearer JWT token (desktop app)
 * 3. NextAuth session cookie (website)
 */
export async function getSession(req: NextRequest): Promise<AuthSession | null> {
  // 1. Dev bypass (only in development)
  if (process.env.NODE_ENV === "development") {
    const devUserId = process.env.CADENCE_DEV_USER_ID;
    if (devUserId) {
      const [user] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.id, devUserId))
        .limit(1);
      if (user) return { userId: user.id, email: user.email };
      return null;
    }
  }

  // 2. Bearer token (desktop app)
  const header = req.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    const token = header.slice(7);
    const payload = await verifyAccessToken(token);
    if (payload) {
      const [user] = await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(eq(users.id, payload.sub))
        .limit(1);
      if (user) return { userId: user.id, email: user.email };
    }
    // Invalid bearer token — don't fall through, return null
    return null;
  }

  // 3. NextAuth session cookie (website)
  const session = await auth();
  if (session?.user?.id) {
    const [user] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);
    if (user) return { userId: user.id, email: user.email };
  }

  return null;
}
