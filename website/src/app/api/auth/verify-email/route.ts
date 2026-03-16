import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, emailVerificationTokens } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { createHash } from "crypto";

/**
 * GET /api/auth/verify-email?token=xxx
 *
 * Validates the verification token and marks the user's email as verified.
 * Redirects to the account page with a success query parameter.
 */
export async function GET(req: NextRequest) {
  try {
    const token = req.nextUrl.searchParams.get("token");
    if (!token) {
      return NextResponse.redirect(new URL("/account?email_error=missing_token", req.url));
    }

    const tokenHash = createHash("sha256").update(token).digest("hex");

    const [record] = await db
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.tokenHash, tokenHash))
      .limit(1);

    if (!record) {
      return NextResponse.redirect(new URL("/account?email_error=invalid_token", req.url));
    }

    // Check expiry
    if (record.expiresAt < new Date()) {
      // Clean up expired token
      await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.id, record.id));
      return NextResponse.redirect(new URL("/account?email_error=expired_token", req.url));
    }

    // Mark the user's email as verified
    await db
      .update(users)
      .set({ emailVerified: true })
      .where(eq(users.id, record.userId));

    // Delete the used token (and any other tokens for this user)
    await db
      .delete(emailVerificationTokens)
      .where(eq(emailVerificationTokens.userId, record.userId));

    return NextResponse.redirect(new URL("/account?email_verified=true", req.url));
  } catch (err) {
    console.error("Email verification error:", err);
    return NextResponse.redirect(new URL("/account?email_error=server_error", req.url));
  }
}
