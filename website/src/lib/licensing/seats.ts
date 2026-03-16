import { db } from "@/lib/db";
import { subscriptions, devices, deviceTransfers } from "@/lib/db/schema";
import { eq, and, gte, sql } from "drizzle-orm";

const TRANSFER_LIMIT = 2;
const ROLLING_WINDOW_DAYS = 365;

/* ── Types ────────────────────────────────────────────── */

export type Plan = "free" | "pro" | "max" | "friends_family";

export interface FeatureFlags {
  libraryBrowsing: boolean;
  editLibrary: "one" | "both";
  healthChecks: boolean;
  healthFix: boolean;
  duplicateDetection: boolean;
  duplicateRemoval: boolean;
  crossLibrarySync: boolean;
  metadataEditing: boolean;
  fileConsolidation: boolean;
  automatedMetadataLookup: boolean;
  bulkOperations: boolean;
  aiFeatures: boolean;
  maxDevices: number;
}

export interface SeatInfo {
  activeDeviceIds: string[];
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
      activeDevices?: { id: string; name: string | null; lastSeen: string }[];
      transfersRemaining?: number;
      transferEligible?: boolean;
    };

export type TransferResult =
  | { ok: true; deviceId: string; seat: SeatInfo }
  | {
      ok: false;
      error: "no_active_subscription" | "transfer_limit_reached" | "device_not_owned";
      transfersRemaining: number;
    };

/* ── Plan → Feature mapping ──────────────────────────── */

const PLAN_FEATURES: Record<Plan, FeatureFlags> = {
  free: {
    libraryBrowsing: true,
    editLibrary: "one",
    healthChecks: true,
    healthFix: false,
    duplicateDetection: true,
    duplicateRemoval: false,
    crossLibrarySync: false,
    metadataEditing: false,
    fileConsolidation: false,
    automatedMetadataLookup: false,
    bulkOperations: false,
    aiFeatures: false,
    maxDevices: 0,
  },
  pro: {
    libraryBrowsing: true,
    editLibrary: "both",
    healthChecks: true,
    healthFix: true,
    duplicateDetection: true,
    duplicateRemoval: true,
    crossLibrarySync: true,
    metadataEditing: true,
    fileConsolidation: false,
    automatedMetadataLookup: false,
    bulkOperations: true,
    aiFeatures: false,
    maxDevices: 1,
  },
  max: {
    libraryBrowsing: true,
    editLibrary: "both",
    healthChecks: true,
    healthFix: true,
    duplicateDetection: true,
    duplicateRemoval: true,
    crossLibrarySync: true,
    metadataEditing: true,
    fileConsolidation: true,
    automatedMetadataLookup: true,
    bulkOperations: true,
    aiFeatures: true,
    maxDevices: 2,
  },
  friends_family: {
    libraryBrowsing: true,
    editLibrary: "both",
    healthChecks: true,
    healthFix: true,
    duplicateDetection: true,
    duplicateRemoval: true,
    crossLibrarySync: true,
    metadataEditing: true,
    fileConsolidation: true,
    automatedMetadataLookup: true,
    bulkOperations: true,
    aiFeatures: true,
    maxDevices: 2,
  },
};

export function getFeaturesForPlan(plan: Plan): FeatureFlags {
  return PLAN_FEATURES[plan] ?? PLAN_FEATURES.free;
}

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

/** Plan tier ranking — higher number wins when multiple active subs exist. */
const PLAN_TIER_RANK: Record<string, number> = {
  free: 0,
  pro: 1,
  max: 2,
  friends_family: 2,
};

async function getActiveSubscription(userId: string) {
  // Fetch ALL active subscriptions so we always pick the highest-tier one.
  // This handles the case where an admin grants a comp sub alongside a Stripe sub.
  const activeSubs = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, "active")));

  if (activeSubs.length === 0) {
    // Debug: check if there are ANY subscriptions for this user
    const [anySub] = await db
      .select({ id: subscriptions.id, status: subscriptions.status, plan: subscriptions.plan })
      .from(subscriptions)
      .where(eq(subscriptions.userId, userId))
      .limit(1);
    if (anySub) {
      console.warn(`[seats] User ${userId} has subscription ${anySub.id} but status="${anySub.status}" plan="${anySub.plan}" (not active)`);
    } else {
      console.warn(`[seats] User ${userId} has no subscriptions at all`);
    }
    return null;
  }

  if (activeSubs.length === 1) return activeSubs[0];

  // Multiple active subs — pick the highest-tier plan
  console.info(`[seats] User ${userId} has ${activeSubs.length} active subscriptions, picking highest tier`);
  activeSubs.sort((a, b) => (PLAN_TIER_RANK[b.plan ?? "free"] ?? 0) - (PLAN_TIER_RANK[a.plan ?? "free"] ?? 0));
  return activeSubs[0];
}

function maxDevicesForPlan(plan: Plan): number {
  return PLAN_FEATURES[plan]?.maxDevices ?? 0;
}

function getActiveDeviceIds(sub: { activeDeviceId: string | null; activeDeviceId2: string | null }): string[] {
  const ids: string[] = [];
  if (sub.activeDeviceId) ids.push(sub.activeDeviceId);
  if (sub.activeDeviceId2) ids.push(sub.activeDeviceId2);
  return ids;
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

async function buildSeatInfo(
  subscriptionId: string,
  currentFingerprint: string,
  sub: { activeDeviceId: string | null; activeDeviceId2: string | null }
): Promise<SeatInfo> {
  const transfersUsed = await getTransfersInWindow(subscriptionId);
  const { windowStart, windowEnd } = windowBounds();
  const activeDeviceIds = getActiveDeviceIds(sub);

  let isThisDeviceActive = false;
  for (const devId of activeDeviceIds) {
    const [dev] = await db.select().from(devices).where(eq(devices.id, devId)).limit(1);
    if (dev && dev.deviceFingerprint === currentFingerprint) {
      isThisDeviceActive = true;
      break;
    }
  }

  return {
    activeDeviceIds,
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
  const activeIds = getActiveDeviceIds(sub);
  const max = maxDevicesForPlan(sub.plan as Plan);

  // Already active on this device — idempotent success
  if (activeIds.some((id) => id === device.id)) {
    return {
      ok: true,
      deviceId: device.id,
      seat: await buildSeatInfo(sub.id, fingerprint, sub),
    };
  }

  // Open slot available
  if (activeIds.length < max) {
    const slotField = !sub.activeDeviceId ? "activeDeviceId" : "activeDeviceId2";
    await db
      .update(subscriptions)
      .set({ [slotField]: device.id, updatedAt: new Date() })
      .where(eq(subscriptions.id, sub.id));

    const updated = { ...sub, [slotField]: device.id };
    return {
      ok: true,
      deviceId: device.id,
      seat: await buildSeatInfo(sub.id, fingerprint, updated),
    };
  }

  // All slots full — seat in use
  const activeDevices: { id: string; name: string | null; lastSeen: string }[] = [];
  for (const devId of activeIds) {
    const [dev] = await db.select().from(devices).where(eq(devices.id, devId)).limit(1);
    if (dev) {
      activeDevices.push({ id: dev.id, name: dev.deviceName, lastSeen: dev.lastSeenAt.toISOString() });
    }
  }

  const transfersUsed = await getTransfersInWindow(sub.id);
  const transfersRemaining = Math.max(0, TRANSFER_LIMIT - transfersUsed);

  return {
    ok: false,
    error: "seat_in_use",
    activeDevices,
    transfersRemaining,
    transferEligible: transfersRemaining > 0,
  };
}

export async function transferDevice(
  userId: string,
  fingerprint: string,
  replaceDeviceId: string,
  name?: string
): Promise<TransferResult> {
  const sub = await getActiveSubscription(userId);
  if (!sub) return { ok: false, error: "no_active_subscription", transfersRemaining: 0 };

  const transfersUsed = await getTransfersInWindow(sub.id);
  if (transfersUsed >= TRANSFER_LIMIT) {
    return { ok: false, error: "transfer_limit_reached", transfersRemaining: 0 };
  }

  // Verify the device being replaced belongs to this user
  if (sub.activeDeviceId !== replaceDeviceId && sub.activeDeviceId2 !== replaceDeviceId) {
    return { ok: false, error: "device_not_owned", transfersRemaining: Math.max(0, TRANSFER_LIMIT - transfersUsed) };
  }

  const device = await ensureDevice(userId, fingerprint, name);
  const now = new Date();

  await db.insert(deviceTransfers).values({
    id: genId(),
    subscriptionId: sub.id,
    fromDeviceId: replaceDeviceId,
    toDeviceId: device.id,
    createdAt: now,
  });

  // Replace the correct slot
  const slotField = sub.activeDeviceId === replaceDeviceId ? "activeDeviceId" : "activeDeviceId2";
  await db
    .update(subscriptions)
    .set({ [slotField]: device.id, updatedAt: now })
    .where(eq(subscriptions.id, sub.id));

  const updated = { ...sub, [slotField]: device.id };
  return {
    ok: true,
    deviceId: device.id,
    seat: await buildSeatInfo(sub.id, fingerprint, updated),
  };
}

export async function deactivateDevice(userId: string, deviceId?: string): Promise<{ ok: boolean }> {
  const sub = await getActiveSubscription(userId);
  if (!sub) return { ok: false };

  const updates: Record<string, unknown> = { updatedAt: new Date() };

  if (deviceId) {
    if (sub.activeDeviceId === deviceId) updates.activeDeviceId = null;
    else if (sub.activeDeviceId2 === deviceId) updates.activeDeviceId2 = null;
    else return { ok: false };
  } else {
    updates.activeDeviceId = null;
    updates.activeDeviceId2 = null;
  }

  await db.update(subscriptions).set(updates).where(eq(subscriptions.id, sub.id));
  return { ok: true };
}

export async function getEntitlements(userId: string, currentFingerprint?: string) {
  const sub = await getActiveSubscription(userId);
  const plan: Plan = (sub?.plan as Plan) ?? "free";
  const features = getFeaturesForPlan(plan);

  if (!sub) {
    return {
      plan,
      subscription: null,
      features,
      seat: null,
    };
  }

  const seat = currentFingerprint
    ? await buildSeatInfo(sub.id, currentFingerprint, sub)
    : null;

  const isComp = sub.stripeSubscriptionId.startsWith("comp_") || sub.stripeSubscriptionId.startsWith("fnf_");

  return {
    plan,
    subscription: {
      id: sub.id,
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd.toISOString(),
      isComp,
    },
    features,
    seat,
  };
}
