/**
 * Cloud backup business logic.
 *
 * Plan gating, quota management, encryption key derivation,
 * auto-purge, and CRUD for the `backups` table.
 */
import { db } from "@/lib/db";
import { backups, subscriptions } from "@/lib/db/schema";
import { eq, and, isNull, asc, desc, sql } from "drizzle-orm";
import { createHmac, randomBytes, randomUUID } from "crypto";
import { getR2ObjectSize } from "@/lib/r2";

// ── Constants ──────────────────────────────────────────────────

/** Maximum backups per user before auto-purge kicks in. */
export const MAX_BACKUPS = 3;

/** Storage cap for friends_family plan (500 MB). */
export const FF_STORAGE_BYTES = 500 * 1024 * 1024;

/** Storage cap for max plan (1 GB). */
export const MAX_STORAGE_BYTES = 1024 * 1024 * 1024;

/** Largest single backup allowed (200 MB). */
export const MAX_SINGLE_BACKUP_BYTES = 200 * 1024 * 1024;

/** Plans eligible for cloud backup. */
const ELIGIBLE_PLANS = new Set(["friends_family", "max"]);

/** Get storage cap based on plan. */
export function storageLimitForPlan(plan: string): number {
  return plan === "max" ? MAX_STORAGE_BYTES : FF_STORAGE_BYTES;
}

// ── Encryption key derivation ──────────────────────────────────

/** Dev-only fallback — never used in production. */
const BACKUP_SECRET_DEV_FALLBACK = "cadence-backup-dev-secret-DO-NOT-USE-IN-PROD";

function getBackupSecret(): string {
  if (!process.env.BACKUP_ENCRYPTION_SECRET && process.env.NODE_ENV === "production") {
    throw new Error("BACKUP_ENCRYPTION_SECRET must be set in production");
  }
  return process.env.BACKUP_ENCRYPTION_SECRET ?? BACKUP_SECRET_DEV_FALLBACK;
}

/**
 * Generate a random per-backup salt (base64url, 16 bytes).
 */
export function generateBackupSalt(): string {
  return randomBytes(16).toString("base64url");
}

/**
 * Derive a 32-byte encryption key for a user's backup.
 * Key is never stored — derived on the fly from userId + salt + keyVersion.
 * Salt is stored per-backup in the DB for retrieval on download.
 */
export function deriveEncryptionKey(userId: string, keyVersion: number, salt?: string): string {
  const hmac = createHmac("sha256", getBackupSecret());
  hmac.update(salt ? `${userId}:${salt}:v${keyVersion}` : `${userId}:v${keyVersion}`);
  return hmac.digest("base64");
}

// ── Plan gating ────────────────────────────────────────────────

/**
 * Assert the user has an active subscription on an eligible plan.
 * Throws a typed error the caller can catch and return as 403.
 */
export async function assertBackupEligible(userId: string): Promise<string> {
  const [sub] = await db
    .select({ plan: subscriptions.plan, status: subscriptions.status })
    .from(subscriptions)
    .where(eq(subscriptions.userId, userId))
    .limit(1);

  if (!sub || sub.status !== "active" || !ELIGIBLE_PLANS.has(sub.plan)) {
    throw new BackupIneligibleError();
  }
  return sub.plan;
}

export class BackupIneligibleError extends Error {
  constructor() {
    super("Cloud backup requires an active Max or Friends & Family plan");
    this.name = "BackupIneligibleError";
  }
}

// ── Quota ──────────────────────────────────────────────────────

export interface BackupQuota {
  backupCount: number;
  usedBytes: number;
  maxBackups: number;
  maxBytes: number;
}

/** Get quota usage for the user (completed, non-deleted backups only). */
export async function getQuota(userId: string, plan: string = "friends_family"): Promise<BackupQuota> {
  const [row] = await db
    .select({
      count: sql<number>`count(*)`,
      total: sql<number>`coalesce(sum(${backups.sizeBytes}), 0)`,
    })
    .from(backups)
    .where(
      and(
        eq(backups.userId, userId),
        eq(backups.status, "complete"),
        isNull(backups.deletedAt)
      )
    );

  return {
    backupCount: Number(row.count),
    usedBytes: Number(row.total),
    maxBackups: MAX_BACKUPS,
    maxBytes: storageLimitForPlan(plan),
  };
}

// ── Auto-purge ─────────────────────────────────────────────────

/**
 * If the user is at or above MAX_BACKUPS, soft-delete the oldest
 * completed backup(s) to make room for one new backup.
 *
 * Returns the R2 keys of purged backups so the caller can
 * best-effort delete them from R2.
 */
export async function autoPurgeIfNeeded(userId: string): Promise<string[]> {
  const { backupCount } = await getQuota(userId);
  if (backupCount < MAX_BACKUPS) return [];

  // How many to delete to make room for 1
  const deleteCount = backupCount - MAX_BACKUPS + 1;

  const oldest = await db
    .select({ id: backups.id, r2Key: backups.r2Key })
    .from(backups)
    .where(
      and(
        eq(backups.userId, userId),
        eq(backups.status, "complete"),
        isNull(backups.deletedAt)
      )
    )
    .orderBy(asc(backups.createdAt))
    .limit(deleteCount);

  if (oldest.length === 0) return [];

  const now = new Date();
  const r2Keys: string[] = [];

  for (const b of oldest) {
    await db
      .update(backups)
      .set({ deletedAt: now })
      .where(eq(backups.id, b.id));
    r2Keys.push(b.r2Key);
  }

  return r2Keys;
}

// ── CRUD ───────────────────────────────────────────────────────

/** Create a new backup record in "pending" status. */
export async function createBackupRecord(
  userId: string,
  sizeBytes: number,
  sources: string[],
  r2Key: string,
  id?: string,
  createdAt?: Date,
  encryptionSalt?: string
): Promise<string> {
  if (!id) id = randomUUID();
  const now = createdAt ?? new Date();

  await db.insert(backups).values({
    id,
    userId,
    sizeBytes,
    sources: JSON.stringify(sources),
    r2Key,
    keyVersion: 1,
    encryptionSalt: encryptionSalt ?? null,
    status: "pending",
    createdAt: now,
  });

  return id;
}

/**
 * Mark a pending backup as complete after the client has
 * successfully uploaded to R2.
 * Returns false if the backup was not found or not owned by the user.
 */
export async function markBackupComplete(
  id: string,
  userId: string
): Promise<boolean> {
  // Look up the pending backup to get r2Key and claimed size
  const [row] = await db
    .select({ r2Key: backups.r2Key, sizeBytes: backups.sizeBytes })
    .from(backups)
    .where(
      and(
        eq(backups.id, id),
        eq(backups.userId, userId),
        eq(backups.status, "pending"),
        isNull(backups.deletedAt)
      )
    )
    .limit(1);

  if (!row) return false;

  // Verify actual R2 object size and update record with real size
  const actualSize = await getR2ObjectSize(row.r2Key);
  const verifiedSize = actualSize ?? row.sizeBytes;

  const result = await db
    .update(backups)
    .set({ status: "complete", sizeBytes: verifiedSize })
    .where(
      and(
        eq(backups.id, id),
        eq(backups.userId, userId),
        eq(backups.status, "pending"),
        isNull(backups.deletedAt)
      )
    );

  return (result.rowsAffected ?? 0) > 0;
}

export interface BackupRecord {
  id: string;
  createdAt: string;
  sizeBytes: number;
  sources: string[];
  status: string;
}

/** List completed, non-deleted backups for the user (newest first). */
export async function listBackups(userId: string): Promise<BackupRecord[]> {
  const rows = await db
    .select({
      id: backups.id,
      createdAt: backups.createdAt,
      sizeBytes: backups.sizeBytes,
      sources: backups.sources,
      status: backups.status,
    })
    .from(backups)
    .where(
      and(
        eq(backups.userId, userId),
        eq(backups.status, "complete"),
        isNull(backups.deletedAt)
      )
    )
    .orderBy(desc(backups.createdAt));

  return rows.map((r) => ({
    id: r.id,
    createdAt: r.createdAt.toISOString(),
    sizeBytes: r.sizeBytes,
    sources: JSON.parse(r.sources) as string[],
    status: r.status,
  }));
}

/** Get a single backup by ID + userId. Returns null if not found / deleted. */
export async function getBackup(
  id: string,
  userId: string
): Promise<{
  id: string;
  r2Key: string;
  keyVersion: number;
  encryptionSalt: string | null;
  sizeBytes: number;
  status: string;
} | null> {
  const [row] = await db
    .select({
      id: backups.id,
      r2Key: backups.r2Key,
      keyVersion: backups.keyVersion,
      encryptionSalt: backups.encryptionSalt,
      sizeBytes: backups.sizeBytes,
      status: backups.status,
    })
    .from(backups)
    .where(
      and(
        eq(backups.id, id),
        eq(backups.userId, userId),
        isNull(backups.deletedAt)
      )
    )
    .limit(1);

  return row ?? null;
}

/**
 * Soft-delete a backup. Returns the R2 key for the caller to
 * best-effort delete from R2, or null if not found.
 */
export async function softDeleteBackup(
  id: string,
  userId: string
): Promise<string | null> {
  const backup = await getBackup(id, userId);
  if (!backup) return null;

  await db
    .update(backups)
    .set({ deletedAt: new Date() })
    .where(
      and(
        eq(backups.id, id),
        eq(backups.userId, userId),
        isNull(backups.deletedAt)
      )
    );

  return backup.r2Key;
}
