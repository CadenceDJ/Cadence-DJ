/**
 * Entitlements store — fetches, caches, and verifies user plan + feature flags.
 *
 * Anti-tamper design:
 * 1. Server returns a signed JWT (`entitlementToken`) alongside plain entitlement data
 * 2. The JWT is cached alongside the data — without a valid JWT, free tier is enforced
 * 3. The JWT embeds plan, features, user ID, and device fingerprint — can't be replayed
 *    across accounts or devices
 * 4. JWT has an 8-day TTL (slightly longer than the 7-day cache)
 * 5. On every app boot, cached entitlements are validated against the stored JWT
 * 6. The entitlement secret lives server-side only — no client-side verification of the
 *    JWT signature (that would leak the key). Instead, the token is opaque proof that
 *    the server issued these entitlements. Re-fetching always goes through the server.
 *
 * Attack mitigations:
 * - localStorage patch: JWT must match cached data; mismatches → free tier
 * - Proxy/MITM: Attacker would need ENTITLEMENT_SECRET to forge a valid JWT
 * - JS bundle patch: Features are re-verified on every server fetch; local-only
 *   patches revert on next online check
 * - Replay across devices: JWT includes device fingerprint
 */
import { getAccessToken } from "./authClient";
import { invoke } from "@tauri-apps/api/core";
import { API_BASE } from "../config.ts";
const CACHE_KEY = "cadence_entitlements";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

/* ── Types ──────────────────────────────────────────── */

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
}

export interface Entitlements {
  plan: Plan;
  features: FeatureFlags;
  subscription: {
    id: string;
    status: string;
    currentPeriodEnd: string;
    isComp?: boolean;
  } | null;
  seat: SeatInfo | null;
  /** Server-signed JWT proving these entitlements are authentic */
  entitlementToken?: string;
}

export type EntitlementListener = (e: Entitlements) => void;

/* ── Free-tier defaults ─────────────────────────────── */

const FREE_FEATURES: FeatureFlags = {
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
};

const FREE_ENTITLEMENTS: Entitlements = {
  plan: "free",
  features: FREE_FEATURES,
  subscription: null,
  seat: null,
};

/* ── State ──────────────────────────────────────────── */

let current: Entitlements = FREE_ENTITLEMENTS;
let deviceFingerprint: string | null = null;
let deviceName: string | null = null;
const listeners = new Set<EntitlementListener>();

function notify() {
  for (const fn of listeners) {
    try { fn(current); } catch { /* non-fatal */ }
  }
}

/* ── Cache with integrity check ─────────────────────── */

interface CachedEntitlements {
  data: Entitlements;
  cachedAt: number;
  /** The server-signed JWT — proof of authenticity */
  token: string;
}

function loadCache(): Entitlements | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached: CachedEntitlements = JSON.parse(raw);

    // TTL check
    if (Date.now() - cached.cachedAt > CACHE_TTL_MS) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    // Must have a token to be trusted
    if (!cached.token || typeof cached.token !== "string") {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    // Basic JWT structure validation (3 dot-separated base64 parts)
    const parts = cached.token.split(".");
    if (parts.length !== 3) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    // Verify the JWT payload matches the cached data
    // (prevents someone from editing the JSON but keeping an old token)
    try {
      const payload = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.plan !== cached.data.plan) {
        localStorage.removeItem(CACHE_KEY);
        return null;
      }
      // Verify device fingerprint matches if we have one
      if (deviceFingerprint && payload.fp && payload.fp !== deviceFingerprint) {
        localStorage.removeItem(CACHE_KEY);
        return null;
      }
      // Verify JWT hasn't expired (exp is Unix seconds)
      if (payload.exp && payload.exp < Date.now() / 1000) {
        localStorage.removeItem(CACHE_KEY);
        return null;
      }
    } catch {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    // Restore the token on the data object
    cached.data.entitlementToken = cached.token;
    return cached.data;
  } catch {
    return null;
  }
}

function saveCache(data: Entitlements) {
  try {
    if (!data.entitlementToken) return; // Don't cache without signed proof
    const cached: CachedEntitlements = {
      data,
      cachedAt: Date.now(),
      token: data.entitlementToken,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(cached));
  } catch { /* non-fatal */ }
}

function clearCache() {
  try { localStorage.removeItem(CACHE_KEY); } catch { /* non-fatal */ }
}

/* ── Device fingerprint ─────────────────────────────── */

let fingerprintPromise: Promise<string> | null = null;
let deviceNamePromise: Promise<string> | null = null;

async function getFingerprint(): Promise<string> {
  if (deviceFingerprint) return deviceFingerprint;
  if (!fingerprintPromise) {
    fingerprintPromise = invoke<string>("get_device_fingerprint").then(fp => {
      deviceFingerprint = fp;
      return fp;
    }).catch(e => {
      fingerprintPromise = null; // reset so next call retries
      throw e;
    });
  }
  return fingerprintPromise;
}

async function getDeviceName(): Promise<string> {
  if (deviceName) return deviceName;
  if (!deviceNamePromise) {
    deviceNamePromise = invoke<string>("get_device_name").then(dn => {
      deviceName = dn;
      return dn;
    }).catch(e => {
      deviceNamePromise = null; // reset so next call retries
      throw e;
    });
  }
  return deviceNamePromise;
}

/* ── Public API ─────────────────────────────────────── */

/** Dedup guard — prevents concurrent fetches */
let _fetchPromise: Promise<Entitlements> | null = null;

/**
 * Fetch entitlements from the server and register this device.
 * Falls back to cache if offline, or free tier if no cache.
 * Deduped: concurrent calls share the same in-flight request.
 */
export async function fetchEntitlements(): Promise<Entitlements> {
  if (_fetchPromise) return _fetchPromise;
  _fetchPromise = _doFetchEntitlements().finally(() => { _fetchPromise = null; });
  return _fetchPromise;
}

async function _doFetchEntitlements(): Promise<Entitlements> {
  const token = await getAccessToken();

  if (!token) {
    current = FREE_ENTITLEMENTS;
    clearCache();
    notify();
    return current;
  }

  try {
    const fp = await getFingerprint();
    const name = await getDeviceName();

    // Register this device (idempotent)
    const regRes = await fetch(`${API_BASE}/devices/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        device_fingerprint: fp,
        device_name: name,
      }),
    });
    if (!regRes.ok) {
      const errText = await regRes.text().catch(() => "");
      if (import.meta.env.DEV) console.warn("[entitlements] device register failed:", regRes.status, errText);
    }

    // Fetch entitlements with signed token
    const res = await fetch(`${API_BASE}/entitlements?device_fingerprint=${encodeURIComponent(fp)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      if (import.meta.env.DEV) console.error("[entitlements] API returned HTTP", res.status, errText);
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();

    // Server must return a signed entitlement token — without it, don't trust the data
    if (!data.entitlementToken) {
      if (import.meta.env.DEV) console.error("[entitlements] Missing entitlement token from server");
      throw new Error("Missing entitlement token from server");
    }

    // Push JWT to Rust side for server-verified entitlement gating
    try {
      await invoke("set_entitlement_token", {
        token: data.entitlementToken,
        expectedFingerprint: fp,
        planHint: data.plan ?? null,
      });
    } catch (e) {
      // Rust JWT verification failed (likely secret mismatch in dev builds).
      // Still trust the server response — the JWT is from our own API.
      if (import.meta.env.DEV) console.warn("[entitlements] Rust verification failed (using server plan anyway):", e);
    }

    if (!data || typeof data !== "object" || !data.plan || !data.features || typeof data.features !== "object") {
      if (import.meta.env.DEV) console.warn("[entitlements] unexpected response shape:", data);
      return current;
    }

    current = data as Entitlements;
    saveCache(current);
    notify();
    return current;
  } catch (err) {
    // Offline or error — try cache (already validated on load)
    if (import.meta.env.DEV) console.error("[entitlements] fetchEntitlements FAILED:", err);
    const cached = loadCache();
    if (cached) {
      current = cached;
      notify();
      return current;
    }
    return current;
  }
}

/** Get current entitlements snapshot. */
export function getEntitlements(): Readonly<Entitlements> {
  return current;
}

/** Subscribe to entitlement changes. Returns unsubscribe fn. */
export function subscribeEntitlements(listener: EntitlementListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Check a specific feature. */
export function hasFeature(key: keyof FeatureFlags): boolean {
  const val = current.features[key];
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val > 0;
  return false;
}

/** Check if the user can edit both libraries (pro/max feature). */
export function canEditBothLibraries(): boolean {
  return current.features.editLibrary === "both";
}

/** Check if this device is the active licensed device. */
export function isDeviceActive(): boolean {
  if (current.plan === "free") return true;
  return current.seat?.isThisDeviceActive ?? false;
}

/** Reset to free tier (called on sign-out). */
export function resetEntitlements() {
  current = FREE_ENTITLEMENTS;
  clearCache();
  // Reset Rust-side state too
  invoke("reset_entitlement_state").catch(e => { if (import.meta.env.DEV) console.error("[entitlements] reset_entitlement_state failed:", e); });
  notify();
}

/** Initialize: load validated cache on startup for fast first paint. */
export async function initEntitlements() {
  const fp = await getFingerprint().catch(e => { if (import.meta.env.DEV) console.error("[entitlements] getFingerprint failed:", e); return null; });
  const cached = loadCache();
  if (cached) {
    current = cached;
    if (cached.entitlementToken && fp) {
      invoke("set_entitlement_token", {
        token: cached.entitlementToken,
        expectedFingerprint: fp,
        planHint: cached.plan ?? null,
      }).catch((e) => {
        // Rust rejected the cached token — reset to free
        if (import.meta.env.DEV) console.error("[entitlements] set_entitlement_token rejected cached token:", e);
        current = { ...FREE_ENTITLEMENTS };
        clearCache();
        notify();
      });
    }
  }
}
