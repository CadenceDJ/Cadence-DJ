/**
 * Authenticated API client for Cadence backend (cadencedj.com).
 * Handles device registration and entitlement checks.
 */
import { getAccessToken } from "./authClient";

const API_BASE = "https://cadencedj.com/api";

interface FetchOptions {
  method?: string;
  body?: unknown;
}

/** Fetch with auto-attached Bearer token. Returns null if not authenticated. */
async function fetchWithAuth(path: string, opts: FetchOptions = {}): Promise<Response | null> {
  const token = await getAccessToken();
  if (!token) return null;

  return fetch(`${API_BASE}${path}`, {
    method: opts.method ?? "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
}

/** Register this device with the backend. */
export async function registerDevice(fingerprint: string, deviceName: string) {
  const res = await fetchWithAuth("/devices/register", {
    method: "POST",
    body: { deviceFingerprint: fingerprint, deviceName },
  });

  if (!res) return { ok: false, error: "Not authenticated" };

  const data = await res.json();
  if (!res.ok) return { ok: false, ...data };
  return { ok: true, ...data };
}

/** Check user entitlements (subscription status, active device). */
export async function getEntitlements() {
  const res = await fetchWithAuth("/entitlements");
  if (!res) return null;
  if (!res.ok) return null;
  return res.json();
}
