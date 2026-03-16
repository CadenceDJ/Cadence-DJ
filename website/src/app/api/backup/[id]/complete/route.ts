import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { markBackupComplete } from "@/lib/backup";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function POST(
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

    const { id } = await params;

    const updated = await markBackupComplete(id, session.userId);
    if (!updated) {
      return withCors(
        NextResponse.json({ error: "Backup not found" }, { status: 404 }),
        req
      );
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Backup complete error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req
    );
  }
}
