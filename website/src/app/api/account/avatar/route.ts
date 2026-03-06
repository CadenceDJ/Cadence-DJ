import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { put, del } from "@vercel/blob";

const MAX_SIZE = 2 * 1024 * 1024; // 2 MB
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

/** Check if avatar upload is enabled (Vercel Blob token configured) */
export async function GET() {
  return NextResponse.json({
    uploadEnabled: !!process.env.BLOB_READ_WRITE_TOKEN,
  });
}

/** Upload a new avatar */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    if (!ALLOWED_TYPES.includes(file.type)) {
      return NextResponse.json(
        { error: "Invalid file type. Allowed: JPEG, PNG, WebP, GIF" },
        { status: 400 },
      );
    }

    if (file.size > MAX_SIZE) {
      return NextResponse.json(
        { error: "File too large. Maximum 2 MB" },
        { status: 400 },
      );
    }

    // Get current avatar URL for cleanup
    const [user] = await db
      .select({ avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    // Upload to Vercel Blob
    const blob = await put(`avatars/${session.userId}`, file, {
      access: "public",
      addRandomSuffix: true,
      contentType: file.type,
    });

    // Save new URL to DB
    await db
      .update(users)
      .set({ avatarUrl: blob.url })
      .where(eq(users.id, session.userId));

    // Delete old blob (best-effort)
    if (user?.avatarUrl) {
      try {
        await del(user.avatarUrl);
      } catch {
        // Old blob may already be gone
      }
    }

    return NextResponse.json({ url: blob.url });
  } catch (err) {
    console.error("Avatar upload error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

/** Remove avatar */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const [user] = await db
      .select({ avatarUrl: users.avatarUrl })
      .from(users)
      .where(eq(users.id, session.userId))
      .limit(1);

    if (user?.avatarUrl) {
      try {
        await del(user.avatarUrl);
      } catch {
        // Blob may already be gone
      }
    }

    await db
      .update(users)
      .set({ avatarUrl: null })
      .where(eq(users.id, session.userId));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Avatar delete error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
