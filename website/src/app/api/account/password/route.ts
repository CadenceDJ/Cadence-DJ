import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { db } from "@/lib/db";
import { users, refreshTokens, authSessions } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";

/**
 * PUT — change password for an authenticated user.
 * Requires current password (unless the user is OAuth-only and setting a password for the first time).
 */

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const body = await req.json();
    const { currentPassword, newPassword } = body as {
      currentPassword?: string;
      newPassword: string;
    };

    // Validate new password
    if (!newPassword || newPassword.length < 8) {
      return withCors(NextResponse.json(
        { error: "New password must be at least 8 characters" },
        { status: 400 }
      ), req);
    }
    if (newPassword.length > 128) {
      return withCors(NextResponse.json(
        { error: "New password is too long" },
        { status: 400 }
      ), req);
    }

    // Fetch current user
    const [user] = await db
      .select({ passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user) {
      return withCors(NextResponse.json({ error: "User not found" }, { status: 404 }), req);
    }

    // If user already has a password, verify the current one
    if (user.passwordHash) {
      if (!currentPassword) {
        return withCors(NextResponse.json(
          { error: "Current password is required" },
          { status: 400 }
        ), req);
      }
      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) {
        return withCors(NextResponse.json(
          { error: "Current password is incorrect" },
          { status: 403 }
        ), req);
      }
    }
    // If no existing password (OAuth user), allow setting one without current password

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await db
      .update(users)
      .set({ passwordHash })
      .where(eq(users.id, session.userId));

    // Invalidate all existing sessions and refresh tokens so the user must re-authenticate
    await db.delete(refreshTokens).where(eq(refreshTokens.userId, session.userId));
    await db.delete(authSessions).where(eq(authSessions.userId, session.userId));

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Password change error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
