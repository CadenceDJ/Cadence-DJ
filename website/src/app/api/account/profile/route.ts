import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { db } from "@/lib/db";
import { users, emailVerificationTokens, oauthAccounts } from "@/lib/db/schema";
import { eq, and, ne } from "drizzle-orm";
import { randomUUID, createHash } from "crypto";
import { sendEmailChangeVerification } from "@/lib/email/send";

/**
 * GET  — return the authenticated user's editable profile fields.
 * PUT  — update profile fields (name, email, phone).
 */

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const [user] = await db
      .select({
        name: users.name,
        firstName: users.firstName,
        lastName: users.lastName,
        artistName: users.artistName,
        country: users.country,
        email: users.email,
        phone: users.phone,
        hasPassword: users.passwordHash,
        emailVerified: users.emailVerified,
        betaAccess: users.betaAccess,
      })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (!user) {
      return withCors(NextResponse.json({ error: "User not found" }, { status: 404 }), req);
    }

    // Fetch linked OAuth providers
    const oauthRows = await db
      .select({ provider: oauthAccounts.provider })
      .from(oauthAccounts)
      .where(eq(oauthAccounts.userId, session.userId));

    return withCors(NextResponse.json({
      name: user.name ?? "",
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      artistName: user.artistName ?? "",
      country: user.country ?? "",
      email: user.email,
      phone: user.phone ?? "",
      hasPassword: !!user.hasPassword,
      emailVerified: user.emailVerified ?? false,
      betaAccess: user.betaAccess ?? false,
      providers: oauthRows.map((o) => o.provider),
    }), req);
  } catch (err) {
    console.error("Profile GET error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(NextResponse.json({ error: "Unauthorized" }, { status: 401 }), req);
    }

    const body = await req.json();
    const { firstName, lastName, artistName, country, email, phone } = body as {
      firstName?: string;
      lastName?: string;
      artistName?: string;
      country?: string;
      email?: string;
      phone?: string;
    };

    const updates: Record<string, string | null> = {};
    let emailPending = false;

    // firstName + lastName → also update combined name
    if (typeof firstName === "string" || typeof lastName === "string") {
      const fn = (firstName ?? "").trim();
      const ln = (lastName ?? "").trim();
      if (fn.length > 50) return withCors(NextResponse.json({ error: "First name is too long" }, { status: 400 }), req);
      if (ln.length > 50) return withCors(NextResponse.json({ error: "Last name is too long" }, { status: 400 }), req);
      updates.firstName = fn || null;
      updates.lastName = ln || null;
      updates.name = [fn, ln].filter(Boolean).join(" ") || null;
    }

    // artistName
    if (typeof artistName === "string") {
      const trimmed = artistName.trim();
      if (trimmed.length > 100) return withCors(NextResponse.json({ error: "Artist name is too long" }, { status: 400 }), req);
      updates.artistName = trimmed || null;
    }

    // country
    if (typeof country === "string") {
      const trimmed = country.trim();
      if (trimmed.length > 100) return withCors(NextResponse.json({ error: "Country is too long" }, { status: 400 }), req);
      updates.country = trimmed || null;
    }

    // phone
    if (phone !== undefined) {
      const trimmed = (phone as string).trim();
      if (trimmed && (!/\d/.test(trimmed) || trimmed.length > 30 || trimmed.length < 7)) {
        return withCors(NextResponse.json({ error: "Invalid phone number" }, { status: 400 }), req);
      }
      updates.phone = trimmed || null;
    }

    // email change — requires re-verification
    if (typeof email === "string") {
      const emailNorm = email.toLowerCase().trim();
      if (!emailNorm || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailNorm)) {
        return withCors(NextResponse.json({ error: "Invalid email address" }, { status: 400 }), req);
      }

      // Check current email
      const [currentUser] = await db
        .select({ email: users.email })
        .from(users)
        .where(eq(users.id, session.userId))
        .limit(1);

      if (currentUser && emailNorm !== currentUser.email) {
        // Check for duplicate
        const [existing] = await db
          .select({ id: users.id })
          .from(users)
          .where(and(eq(users.email, emailNorm), ne(users.id, session.userId)))
          .limit(1);

        if (existing) {
          return withCors(NextResponse.json({ error: "Email is already in use" }, { status: 409 }), req);
        }

        // Delete any existing verification tokens for this user
        await db
          .delete(emailVerificationTokens)
          .where(eq(emailVerificationTokens.userId, session.userId));

        // Generate verification token
        const rawToken = randomUUID();
        const tokenHash = createHash("sha256").update(rawToken).digest("hex");
        const now = new Date();

        await db.insert(emailVerificationTokens).values({
          id: randomUUID(),
          userId: session.userId,
          tokenHash,
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000), // 24 hours
          createdAt: now,
        });

        // Send verification email to the NEW address
        const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
        const verifyUrl = `${APP_URL}/api/auth/verify-email?token=${rawToken}`;
        sendEmailChangeVerification(emailNorm, verifyUrl).catch((err) =>
          console.error("Email change verification send failed:", err)
        );

        emailPending = true;
      }
      // If same email, just ignore — no update needed
    }

    // Apply updates
    const fieldsToUpdate = Object.keys(updates).length;
    if (fieldsToUpdate === 0 && !emailPending) {
      return withCors(NextResponse.json({ error: "No fields to update" }, { status: 400 }), req);
    }

    if (fieldsToUpdate > 0) {
      await db.update(users).set(updates).where(eq(users.id, session.userId));
    }

    return withCors(NextResponse.json({
      ok: true,
      ...(emailPending ? { emailPending: true, message: "Verification email sent to new address" } : {}),
    }), req);
  } catch (err) {
    console.error("Profile PUT error:", err);
    return withCors(NextResponse.json({ error: "Internal server error" }, { status: 500 }), req);
  }
}
