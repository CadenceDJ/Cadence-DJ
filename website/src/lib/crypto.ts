/**
 * AES-256-GCM encryption/decryption for sensitive tokens at rest.
 *
 * Uses TOKEN_ENCRYPTION_KEY if available, falls back to BACKUP_ENCRYPTION_SECRET.
 * Key must be a 64-character hex string (32 bytes).
 */
import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGO = "aes-256-gcm";

function getKey(): Buffer {
  const hex = (process.env.TOKEN_ENCRYPTION_KEY || process.env.BACKUP_ENCRYPTION_SECRET || "").trim();
  if (!hex || hex.length !== 64) {
    throw new Error(
      "TOKEN_ENCRYPTION_KEY (or BACKUP_ENCRYPTION_SECRET) must be a 64-char hex string (32 bytes)."
    );
  }
  return Buffer.from(hex, "hex");
}

/**
 * Encrypt plaintext. Returns "iv:authTag:ciphertext" as hex-encoded segments.
 */
export function encrypt(text: string): string {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGO, key, iv);
  const encrypted = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypt a string produced by encrypt(). Returns the original plaintext.
 */
export function decrypt(encrypted: string): string {
  const key = getKey();
  const parts = encrypted.split(":");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted format — expected iv:authTag:ciphertext");
  }
  const [ivHex, authTagHex, ciphertextHex] = parts;
  const iv = Buffer.from(ivHex, "hex");
  const authTag = Buffer.from(authTagHex, "hex");
  const ciphertext = Buffer.from(ciphertextHex, "hex");
  const decipher = createDecipheriv(ALGO, key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString("utf8");
}

/**
 * Check whether a string looks like it was encrypted by this module.
 * Useful for migrating existing plaintext tokens.
 */
export function isEncrypted(value: string): boolean {
  const parts = value.split(":");
  return parts.length === 3 && parts[0].length === 24 && parts[1].length === 32;
}

/**
 * Safely decrypt a token — returns plaintext for unencrypted values (migration-safe).
 */
export function decryptToken(value: string): string {
  if (!value) return value;
  try {
    if (isEncrypted(value)) return decrypt(value);
  } catch {
    // If decryption fails, return as-is (likely plaintext from before encryption was added)
  }
  return value;
}

/**
 * Check if encryption is available (key is configured).
 */
export function isEncryptionAvailable(): boolean {
  const hex = (process.env.TOKEN_ENCRYPTION_KEY || process.env.BACKUP_ENCRYPTION_SECRET || "").trim();
  return hex.length === 64;
}
