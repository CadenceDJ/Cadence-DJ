import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { rateLimit, setRateLimitHeaders, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { backupPresignSchema, zodFirstError } from "@/lib/validations";
import {
  assertBackupEligible,
  BackupIneligibleError,
  getQuota,
  autoPurgeIfNeeded,
  createBackupRecord,
  deriveEncryptionKey,
  generateBackupSalt,
  storageLimitForPlan,
} from "@/lib/backup";
import { generatePresignedUploadUrl, PRESIGN_EXPIRY_SEC } from "@/lib/r2";
import { deleteFromR2 } from "@/lib/r2";
import { randomUUID } from "crypto";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(
        NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
        req
      );
    }

    // Rate limit by user ID
    const rl = await rateLimit(
      `backup-presign:${session.userId}`,
      AUTH_RATE_LIMITS.backupPresign
    );
    if (!rl.success) {
      const res = NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
      setRateLimitHeaders(res, rl, AUTH_RATE_LIMITS.backupPresign);
      return withCors(res, req);
    }

    // Plan gating
    let userPlan: string;
    try {
      userPlan = await assertBackupEligible(session.userId);
    } catch (err) {
      if (err instanceof BackupIneligibleError) {
        return withCors(
          NextResponse.json({ error: err.message }, { status: 403 }),
          req
        );
      }
      throw err;
    }

    // Validate body
    const body = await req.json();
    const parsed = backupPresignSchema.safeParse(body);
    if (!parsed.success) {
      return withCors(
        NextResponse.json(zodFirstError(parsed.error), { status: 400 }),
        req
      );
    }
    const { sizeBytes, sources, localCreatedAt } = parsed.data;

    // Quota check (plan-aware: max=1GB, friends_family=500MB)
    const maxBytes = storageLimitForPlan(userPlan);
    const quota = await getQuota(session.userId, userPlan);
    if (quota.usedBytes + sizeBytes > maxBytes) {
      return withCors(
        NextResponse.json(
          {
            error: "Storage quota exceeded",
            usedBytes: quota.usedBytes,
            maxBytes,
          },
          { status: 409 }
        ),
        req
      );
    }

    // Auto-purge oldest if at limit
    const purgedKeys = await autoPurgeIfNeeded(session.userId);
    for (const key of purgedKeys) {
      try {
        await deleteFromR2(key);
      } catch (e) {
        console.warn("[backup] purge R2 key failed:", key, e);
      }
    }

    // Generate R2 key, salt, and create record
    const backupId = randomUUID();
    const r2Key = `backups/${session.userId}/${backupId}.zip`;
    const encryptionSalt = generateBackupSalt();

    await createBackupRecord(session.userId, sizeBytes, sources, r2Key, backupId, localCreatedAt ? new Date(localCreatedAt) : undefined, encryptionSalt);

    // Generate presigned upload URL (falls back to placeholder if R2 not configured)
    let uploadUrl: string;
    try {
      const encKey = deriveEncryptionKey(session.userId, 1, encryptionSalt);
      const result = await generatePresignedUploadUrl(r2Key, sizeBytes, encKey);
      uploadUrl = result.url;
    } catch {
      // R2 not configured yet — return placeholder for integration testing
      uploadUrl = `https://placeholder.r2.dev/${r2Key}?X-Amz-Expires=${PRESIGN_EXPIRY_SEC}`;
    }

    return withCors(
      NextResponse.json({
        ok: true,
        backupId,
        uploadUrl,
        expiresIn: PRESIGN_EXPIRY_SEC,
      }),
      req
    );
  } catch (err) {
    console.error("Backup presign error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req
    );
  }
}
