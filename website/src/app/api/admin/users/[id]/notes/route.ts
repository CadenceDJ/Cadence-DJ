import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { adminNotes } from "@/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { randomUUID } from "crypto";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { error } = await requireAdmin(req);
    if (error) return error;

    const { id: userId } = await params;

    const notes = await db
      .select()
      .from(adminNotes)
      .where(eq(adminNotes.userId, userId))
      .orderBy(desc(adminNotes.createdAt));

    return NextResponse.json({
      notes: notes.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error("Admin notes GET error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id: userId } = await params;
    const { content } = await req.json();

    if (!content || typeof content !== "string" || content.trim().length === 0) {
      return NextResponse.json({ error: "Note content is required" }, { status: 400 });
    }

    const note = {
      id: randomUUID(),
      userId,
      adminEmail: session!.email,
      content: content.trim(),
      createdAt: new Date(),
    };

    await db.insert(adminNotes).values(note);

    return NextResponse.json({
      ok: true,
      note: { ...note, createdAt: note.createdAt.toISOString() },
    });
  } catch (err) {
    console.error("Admin notes POST error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
