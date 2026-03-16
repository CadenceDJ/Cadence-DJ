import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/admin";
import { db } from "@/lib/db";
import { devices, subscriptions, adminCredits } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; deviceId: string }> }
) {
  try {
    const { session, error } = await requireAdmin(req);
    if (error) return error;

    const { id: userId, deviceId } = await params;

    // Verify device belongs to user
    const [device] = await db
      .select()
      .from(devices)
      .where(and(eq(devices.id, deviceId), eq(devices.userId, userId)))
      .limit(1);

    if (!device) {
      return NextResponse.json({ error: "Device not found" }, { status: 404 });
    }

    // If this device is active in either slot, clear it
    const [sub] = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .limit(1);

    if (sub) {
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (sub.activeDeviceId === deviceId) updates.activeDeviceId = null;
      if (sub.activeDeviceId2 === deviceId) updates.activeDeviceId2 = null;
      if (updates.activeDeviceId !== undefined || updates.activeDeviceId2 !== undefined) {
        await db.update(subscriptions).set(updates).where(eq(subscriptions.id, sub.id));
      }
    }

    // Delete the device
    await db.delete(devices).where(eq(devices.id, deviceId));

    // Audit log
    await db.insert(adminCredits).values({
      id: randomUUID(),
      userId,
      adminEmail: session.email,
      action: "delete_device",
      note: `Deleted device ${deviceId}`,
      createdAt: new Date(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("Admin delete device error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
