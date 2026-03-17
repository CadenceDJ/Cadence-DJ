/**
 * R2 storage helpers for cloud backup.
 *
 * Uses @aws-sdk/client-s3 with S3-compatible R2 endpoint.
 * R2 provides automatic encryption at rest. Presigned URLs
 * allow direct client upload/download without SSE-C headers.
 */
import { S3Client, DeleteObjectCommand, PutObjectCommand, GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// ── Config ──────────────────────────────────────────────────

const R2_ACCOUNT_ID = process.env.R2_ACCOUNT_ID ?? "";
const R2_ACCESS_KEY_ID = process.env.R2_ACCESS_KEY_ID ?? "";
const R2_SECRET_ACCESS_KEY = process.env.R2_SECRET_ACCESS_KEY ?? "";
const R2_BUCKET_NAME = process.env.R2_BUCKET_NAME || "cadencebackups";

/** Default presigned URL expiry in seconds (15 minutes). */
export const PRESIGN_EXPIRY_SEC = 900;

// ── S3 Client ───────────────────────────────────────────────

function getS3Client(): S3Client {
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error("R2 environment variables are not configured");
  }
  return new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
  });
}

// ── Presigned Upload ────────────────────────────────────────

/**
 * Generate a presigned PUT URL for uploading a backup to R2.
 */
export async function generatePresignedUploadUrl(
  r2Key: string,
  sizeBytes: number,
  _encryptionKey?: string,
  expiresInSec: number = PRESIGN_EXPIRY_SEC
): Promise<{ url: string; r2Key: string }> {
  const client = getS3Client();
  const command = new PutObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: r2Key,
    ContentLength: sizeBytes,
  });

  const url = await getSignedUrl(client, command, { expiresIn: expiresInSec });
  return { url, r2Key };
}

// ── Presigned Download ──────────────────────────────────────

/**
 * Generate a presigned GET URL for downloading a backup from R2.
 */
export async function generatePresignedDownloadUrl(
  r2Key: string,
  _encryptionKey?: string,
  expiresInSec: number = PRESIGN_EXPIRY_SEC
): Promise<{ url: string }> {
  const client = getS3Client();
  const command = new GetObjectCommand({
    Bucket: R2_BUCKET_NAME,
    Key: r2Key,
  });

  const url = await getSignedUrl(client, command, { expiresIn: expiresInSec });
  return { url };
}

// ── Delete ──────────────────────────────────────────────────

/**
 * Delete an object from R2. Best-effort — does not throw on missing keys.
 */
export async function deleteFromR2(r2Key: string): Promise<void> {
  const client = getS3Client();
  await client.send(
    new DeleteObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: r2Key,
    })
  );
}

// ── Head (size verification) ───────────────────────────────

/**
 * Get the actual size of an object in R2. Returns undefined if not found.
 */
export async function getR2ObjectSize(r2Key: string): Promise<number | undefined> {
  const client = getS3Client();
  try {
    const head = await client.send(
      new HeadObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: r2Key,
      })
    );
    return head.ContentLength;
  } catch {
    return undefined;
  }
}
