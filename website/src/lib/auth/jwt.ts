/**
 * JWT helpers for issuing & verifying access/refresh tokens.
 * Used by the desktop-callback and refresh endpoints.
 */
import { SignJWT, jwtVerify } from "jose";
import { randomBytes, createHash } from "crypto";

export function getAuthSecret(): Uint8Array {
  if (!process.env.AUTH_SECRET && process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET must be set in production");
  }
  return new TextEncoder().encode(
    process.env.AUTH_SECRET ?? "cadence-dev-secret-DO-NOT-USE-IN-PROD"
  );
}

const ACCESS_TOKEN_TTL = "1h";
const REFRESH_TOKEN_BYTES = 48;

export interface JWTPayload {
  sub: string; // user ID
  email: string;
}

/** Sign a short-lived access token (JWT). */
export async function signAccessToken(payload: JWTPayload): Promise<string> {
  return new SignJWT({ email: payload.email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_TTL)
    .sign(getAuthSecret());
}

/** Verify an access token and return payload. */
export async function verifyAccessToken(token: string): Promise<JWTPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getAuthSecret());
    if (!payload.sub || typeof payload.email !== "string") return null;
    return { sub: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

/** Generate a random refresh token string. */
export function generateRefreshToken(): string {
  return randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
}

/** Hash a token (sha256 hex) for safe DB storage. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Alias for hashToken — kept for existing imports. */
export const hashRefreshToken = hashToken;

/* ── Entitlement tokens (signed, not encrypted) ──────── */

function getEntitlementSecret(): Uint8Array {
  if (!process.env.ENTITLEMENT_SECRET && process.env.NODE_ENV === "production") {
    throw new Error("ENTITLEMENT_SECRET must be set in production");
  }
  return new TextEncoder().encode(
    process.env.ENTITLEMENT_SECRET ?? "cadence-entitlement-dev-DO-NOT-USE-IN-PROD"
  );
}

const ENTITLEMENT_TTL = "8d"; // slightly longer than client cache (7d)

/**
 * Sign an entitlement payload into a JWT.
 * This lets the desktop app verify entitlements are authentic
 * (not tampered with in localStorage or via proxy).
 */
export async function signEntitlementToken(payload: Record<string, unknown>): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(ENTITLEMENT_TTL)
    .sign(getEntitlementSecret());
}

/** Verify an entitlement token. Returns null if invalid/expired. */
export async function verifyEntitlementToken(token: string): Promise<Record<string, unknown> | null> {
  try {
    const { payload } = await jwtVerify(token, getEntitlementSecret());
    return payload as Record<string, unknown>;
  } catch {
    return null;
  }
}
