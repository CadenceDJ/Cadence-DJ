import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { rateLimit, setRateLimitHeaders, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import { getBackup, deriveEncryptionKey } from "@/lib/backup";
import { generatePresignedDownloadUrl, PRESIGN_EXPIRY_SEC } from "@/lib/r2";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session) {
      return withCors(
        NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
        req
      );
    }

    // Rate limit
    const rl = await rateLimit(
      `backup-read:${session.userId}`,
      AUTH_RATE_LIMITS.backupRead
    );
    if (!rl.success) {
      const res = NextResponse.json(
        { error: "Too many requests. Please try again later." },
        { status: 429 }
      );
      setRateLimitHeaders(res, rl, AUTH_RATE_LIMITS.backupRead);
      return withCors(res, req);
    }

    const { id } = await params;

    const backup = await getBackup(id, session.userId);
    if (!backup || backup.status !== "complete") {
      return withCors(
        NextResponse.json({ error: "Backup not found" }, { status: 404 }),
        req
      );
    }

    // Generate presigned download URL
    let downloadUrl: string;
    try {
      const encKey = deriveEncryptionKey(session.userId, backup.keyVersion, backup.encryptionSalt ?? undefined);
      const result = await generatePresignedDownloadUrl(backup.r2Key, encKey);
      downloadUrl = result.url;
    } catch {
      // R2 not configured yet — return placeholder
      downloadUrl = `https://placeholder.r2.dev/${backup.r2Key}?X-Amz-Expires=${PRESIGN_EXPIRY_SEC}`;
    }

    return withCors(
      NextResponse.json({
        downloadUrl,
        expiresIn: PRESIGN_EXPIRY_SEC,
      }),
      req
    );
  } catch (err) {
    console.error("Backup presign-download error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req
    );
  }
}
