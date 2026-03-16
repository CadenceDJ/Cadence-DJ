import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { rateLimit, setRateLimitHeaders, AUTH_RATE_LIMITS } from "@/lib/rate-limit";
import {
  assertBackupEligible,
  BackupIneligibleError,
  getQuota,
} from "@/lib/backup";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function GET(req: NextRequest) {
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

    const quota = await getQuota(session.userId, userPlan);

    return withCors(NextResponse.json(quota), req);
  } catch (err) {
    console.error("Backup quota error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req
    );
  }
}
