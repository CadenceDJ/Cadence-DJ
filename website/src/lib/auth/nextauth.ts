/**
 * NextAuth.js v5 configuration.
 * Providers: Credentials (email + password), Google, Apple.
 *
 * Env vars needed for OAuth:
 *   AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET
 *   AUTH_APPLE_ID / AUTH_APPLE_SECRET (Apple Sign In)
 */
import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import Apple from "next-auth/providers/apple";
import { db } from "@/lib/db";
import { users, oauthAccounts } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { randomUUID } from "crypto";
import { verifyTurnstileToken } from "@/lib/turnstile";

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  providers: [
    Credentials({
      name: "Email",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        turnstileToken: { label: "Turnstile", type: "text" },
      },
      async authorize(credentials, request) {
        if (!credentials?.email || !credentials?.password) return null;

        // Verify Turnstile CAPTCHA
        const captcha = await verifyTurnstileToken(
          credentials.turnstileToken as string | undefined
        );
        if (!captcha.success) return null;

        const email = String(credentials.email).toLowerCase().trim();
        const password = String(credentials.password);

        const [user] = await db
          .select()
          .from(users)
          .where(eq(users.email, email))
          .limit(1);

        if (!user?.passwordHash) return null;

        const valid = await bcrypt.compare(password, user.passwordHash);
        if (!valid) return null;

        // NOTE: email verification check disabled to conserve Resend quota.
        // Re-enable when email volume justifies the cost:
        // if (!user.emailVerified) throw new EmailNotVerifiedError();

        return { id: user.id, email: user.email, name: user.name };
      },
    }),
    // Only register providers if env vars are set
    ...(process.env.AUTH_GOOGLE_ID
      ? [
          Google({
            clientId: process.env.AUTH_GOOGLE_ID,
            clientSecret: process.env.AUTH_GOOGLE_SECRET ?? "",
          }),
        ]
      : []),
    ...(process.env.AUTH_APPLE_ID
      ? [
          Apple({
            clientId: process.env.AUTH_APPLE_ID,
            clientSecret: process.env.AUTH_APPLE_SECRET!,
          }),
        ]
      : []),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/login",
  },
  callbacks: {
    async signIn({ user, account }) {
      // Credentials flow — already validated in authorize()
      if (account?.provider === "credentials") return true;

      // OAuth flow (Google / Apple) — link or create account
      if (!account || !user.email) return false;

      const email = user.email.toLowerCase().trim();
      const provider = account.provider;
      const providerAccountId = account.providerAccountId;

      // Check if this OAuth account is already linked
      const [existingOAuth] = await db
        .select()
        .from(oauthAccounts)
        .where(
          and(
            eq(oauthAccounts.provider, provider),
            eq(oauthAccounts.providerAccountId, providerAccountId)
          )
        )
        .limit(1);

      if (existingOAuth) {
        // Known OAuth account — sign in
        user.id = existingOAuth.userId;
        return true;
      }

      // Check if a user with this email already exists
      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

      if (existingUser) {
        // Link OAuth to existing user
        await db.insert(oauthAccounts).values({
          id: randomUUID(),
          userId: existingUser.id,
          provider,
          providerAccountId,
          createdAt: new Date(),
        });
        user.id = existingUser.id;
        return true;
      }

      // Create new user + link OAuth
      const userId = randomUUID();
      await db.insert(users).values({
        id: userId,
        email,
        name: user.name || null,
        passwordHash: null, // OAuth users have no password
        emailVerified: true, // OAuth provider already verified the email
        marketingOptIn: false,
        createdAt: new Date(),
      });

      await db.insert(oauthAccounts).values({
        id: randomUUID(),
        userId,
        provider,
        providerAccountId,
        createdAt: new Date(),
      });

      user.id = userId;
      return true;
    },
    async jwt({ token, user, profile, trigger }) {
      if (user) {
        token.id = user.id;
      }
      // Persist Google profile picture in the JWT
      if (profile?.picture) {
        token.picture = profile.picture as string;
      }
      // On sign-in or manual session update, check DB for custom avatar
      if (trigger === "signIn" || trigger === "update") {
        const userId = (token.id ?? user?.id) as string | undefined;
        if (userId) {
          const [dbUser] = await db
            .select({ avatarUrl: users.avatarUrl, emailVerified: users.emailVerified })
            .from(users)
            .where(eq(users.id, userId))
            .limit(1);
          token.customAvatar = dbUser?.avatarUrl ?? null;
          token.emailVerified = dbUser?.emailVerified ?? false;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (token.id) {
        session.user.id = token.id as string;
      }
      // Custom avatar takes priority over OAuth provider picture
      if (token.customAvatar) {
        session.user.image = token.customAvatar as string;
      } else if (token.picture) {
        session.user.image = token.picture as string;
      }
      // Expose email verification status + Google picture for import option
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const ext = session.user as any;
      ext.emailVerified = token.emailVerified ?? false;
      ext.googleImage = token.picture ?? null;
      return session;
    },
  },
});
