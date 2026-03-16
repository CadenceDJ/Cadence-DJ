import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { withCors, handlePreflight } from "@/lib/cors";
import { softDeleteBackup } from "@/lib/backup";
import { deleteFromR2 } from "@/lib/r2";

export async function OPTIONS(req: NextRequest) {
  return handlePreflight(req) ?? new NextResponse(null, { status: 204 });
}

export async function DELETE(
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

    const r2Key = await softDeleteBackup(id, session.userId);
    if (!r2Key) {
      return withCors(
        NextResponse.json({ error: "Backup not found" }, { status: 404 }),
        req
      );
    }

    // Best-effort R2 deletion — soft delete is authoritative
    try {
      await deleteFromR2(r2Key);
    } catch (e) {
      console.warn("[backup] R2 deletion failed (soft delete still applied):", e);
    }

    return withCors(NextResponse.json({ ok: true }), req);
  } catch (err) {
    console.error("Backup delete error:", err);
    return withCors(
      NextResponse.json({ error: "Internal server error" }, { status: 500 }),
      req
    );
  }
}
