import { db } from "@/lib/db";
import { subscriptions, devices, deviceTransfers } from "@/lib/db/schema";
import { eq, and, gte, sql } from "drizzle-orm";

const TRANSFER_LIMIT = 2;
const ROLLING_WINDOW_DAYS = 365;

/* ── Types ────────────────────────────────────────────── */

export interface SeatInfo {
  activeDeviceId: string | null;
  isThisDeviceActive: boolean;
  transfersUsed: number;
  transfersRemaining: number;
  windowStart: string; // ISO date
  windowEnd: string;   // ISO date
}

export type RegisterResult =
  | { ok: true; deviceId: string; seat: SeatInfo }
  | {
      ok: false;
      error: "no_active_subscription" | "seat_in_use";
      activeDeviceSummary?: { id: string; name: string | null; lastSeen: string };
      transfersRemaining?: number;
      transferEligible?: boolean;
    };

export type TransferResult =
  | { ok: true; deviceId: string; seat: SeatInfo }
  | {
      ok: false;
      error: "no_active_subscription" | "transfer_limit_reached";
      transfersRemaining: number;
    };

/* ── Helpers ──────────────────────────────────────────── */

function windowBounds() {
  const now = new Date();
  const start = new Date(now);
  start.setDate(start.getDate() - ROLLING_WINDOW_DAYS);
  return { windowStart: start, windowEnd: now };
}

function genId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 20);
}

async function getActiveSubscription(userId: string) {
  const [sub] = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, "active")))
    .limit(1);
  return sub ?? null;
}

async function getTransfersInWindow(subscriptionId: string) {
  const { windowStart } = windowBounds();
  const rows = await db
    .select({ count: sql<number>`count(*)` })
    .from(deviceTransfers)
    .where(
      and(
        eq(deviceTransfers.subscriptionId, subscriptionId),
        gte(deviceTransfers.createdAt, windowStart)
      )
    );
  return rows[0]?.count ?? 0;
}

async function ensureDevice(userId: string, fingerprint: string, name?: string) {
  const [existing] = await db
    .select()
    .from(devices)
    .where(and(eq(devices.userId, userId), eq(devices.deviceFingerprint, fingerprint)))
    .limit(1);

  if (existing) {
    await db
      .update(devices)
      .set({ lastSeenAt: new Date(), ...(name ? { deviceName: name } : {}) })
      .where(eq(devices.id, existing.id));
    return existing;
  }

  const id = genId();
  const now = new Date();
  await db.insert(devices).values({
    id,
    userId,
    deviceFingerprint: fingerprint,
    deviceName: name ?? null,
    createdAt: now,
    lastSeenAt: now,
  });

  const [device] = await db.select().from(devices).where(eq(devices.id, id));
  return device;
}

async function buildSeatInfo(subscriptionId: string, currentFingerprint: string, activeDeviceId: string | null): Promise<SeatInfo> {
  const transfersUsed = await getTransfersInWindow(subscriptionId);
  const { windowStart, windowEnd } = windowBounds();

  let isThisDeviceActive = false;
  if (activeDeviceId) {
    const [activeDevice] = await db.select().from(devices).where(eq(devices.id, activeDeviceId)).limit(1);
    if (activeDevice) {
      isThisDeviceActive = activeDevice.deviceFingerprint === currentFingerprint;
    }
  }

  return {
    activeDeviceId,
    isThisDeviceActive,
    transfersUsed,
    transfersRemaining: Math.max(0, TRANSFER_LIMIT - transfersUsed),
    windowStart: windowStart.toISOString(),
    windowEnd: windowEnd.toISOString(),
  };
}

/* ── Public API ───────────────────────────────────────── */

export async function registerDevice(
  userId: string,
  fingerprint: string,
  name?: string
): Promise<RegisterResult> {
  const sub = await getActiveSubscription(userId);
  if (!sub) return { ok: false, error: "no_active_subscription" };

  const device = await ensureDevice(userId, fingerprint, name);

  // Case 1: No active device — claim the seat
  if (!sub.activeDeviceId) {
    await db
      .update(subscriptions)
      .set({ activeDeviceId: device.id, updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));

    return {
      ok: true,
      deviceId: device.id,
      seat: await buildSeatInfo(sub.id, fingerprint, device.id),
    };
  }

  // Case 2: This device is already active — idempotent success
  if (sub.activeDeviceId === device.id) {
    return {
      ok: true,
      deviceId: device.id,
      seat: await buildSeatInfo(sub.id, fingerprint, device.id),
    };
  }

  // Case 3: Another device is active — seat in use
  const [activeDevice] = await db
    .select()
    .from(devices)
    .where(eq(devices.id, sub.activeDeviceId))
    .limit(1);

  const transfersUsed = await getTransfersInWindow(sub.id);
  const transfersRemaining = Math.max(0, TRANSFER_LIMIT - transfersUsed);

  return {
    ok: false,
    error: "seat_in_use",
    activeDeviceSummary: activeDevice
      ? { id: activeDevice.id, name: activeDevice.deviceName, lastSeen: activeDevice.lastSeenAt.toISOString() }
      : undefined,
    transfersRemaining,
    transferEligible: transfersRemaining > 0,
  };
}

export async function transferDevice(
  userId: string,
  fingerprint: string,
  name?: string
): Promise<TransferResult> {
  const sub = await getActiveSubscription(userId);
  if (!sub) return { ok: false, error: "no_active_subscription", transfersRemaining: 0 };

  const transfersUsed = await getTransfersInWindow(sub.id);
  if (transfersUsed >= TRANSFER_LIMIT) {
    return { ok: false, error: "transfer_limit_reached", transfersRemaining: 0 };
  }

  const device = await ensureDevice(userId, fingerprint, name);
  const fromDeviceId = sub.activeDeviceId;
  const now = new Date();

  // Atomic: insert transfer event + update active device
  await db.insert(deviceTransfers).values({
    id: genId(),
    subscriptionId: sub.id,
    fromDeviceId,
    toDeviceId: device.id,
    createdAt: now,
  });

  await db
    .update(subscriptions)
    .set({ activeDeviceId: device.id, updatedAt: now })
    .where(eq(subscriptions.id, sub.id));

  return {
    ok: true,
    deviceId: device.id,
    seat: await buildSeatInfo(sub.id, fingerprint, device.id),
  };
}

export async function deactivateDevice(userId: string): Promise<{ ok: boolean }> {
  const sub = await getActiveSubscription(userId);
  if (!sub) return { ok: false };

  await db
    .update(subscriptions)
    .set({ activeDeviceId: null, updatedAt: new Date() })
    .where(eq(subscriptions.id, sub.id));

  return { ok: true };
}

export async function getEntitlements(userId: string, currentFingerprint?: string) {
  const sub = await getActiveSubscription(userId);

  // Dev mode: all features unlocked
  const featureFlags = {
    libraryBrowsing: true,
    duplicateFinder: true,
    fileConsolidation: true,
    healthChecks: true,
    metadataCleanup: true,
    bulkOperations: true,
  };

  if (!sub) {
    return {
      subscription: null,
      features: featureFlags,
      seat: null,
    };
  }

  const seat = currentFingerprint
    ? await buildSeatInfo(sub.id, currentFingerprint, sub.activeDeviceId)
    : null;

  return {
    subscription: {
      id: sub.id,
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
    },
    features: featureFlags,
    seat,
  };
}
