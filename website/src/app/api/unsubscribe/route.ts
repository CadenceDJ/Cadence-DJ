import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { waitlistEntries } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { createHmac, timingSafeEqual } from "crypto";

const UNSUB_SECRET = process.env.UNSUBSCRIBE_SECRET || process.env.AUTH_SECRET || "";

/** Generate an HMAC token for an unsubscribe link. */
export function generateUnsubscribeToken(id: string): string {
  return createHmac("sha256", UNSUB_SECRET).update(id).digest("hex");
}

function verifyUnsubscribeToken(id: string, token: string): boolean {
  const expected = generateUnsubscribeToken(id);
  if (expected.length !== token.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(token));
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  try {
    const { id, token } = await req.json();
    if (!id || typeof id !== "string") {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }
    if (!token || typeof token !== "string" || !verifyUnsubscribeToken(id, token)) {
      return NextResponse.json({ error: "Invalid or missing token" }, { status: 403 });
    }

    const [entry] = await db
      .select({ id: waitlistEntries.id, email: waitlistEntries.email })
      .from(waitlistEntries)
      .where(eq(waitlistEntries.id, id))
      .limit(1);

    if (!entry) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    // Remove the waitlist entry to unsubscribe
    await db
      .delete(waitlistEntries)
      .where(eq(waitlistEntries.id, id));

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Unsubscribe error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
