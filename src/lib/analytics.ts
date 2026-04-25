/**
 * Simple analytics — fire-and-forget event tracking.
 * Events are POST'd to the API. Failures are silently ignored.
 */
import { API_BASE } from "../config";
import { getAccessToken } from "../auth/authClient";

interface EventPayload {
  event: string;
  properties?: Record<string, string | number | boolean | null>;
}

/** Track an event. Fire-and-forget — never throws. */
export function trackEvent(event: string, properties?: Record<string, string | number | boolean | null>) {
  _send({ event, properties }).catch(() => {}); // best-effort — analytics are fire-and-forget
}

async function _send(payload: EventPayload) {
  // Skip the network round-trip in dev / runtime-audit so the
  // observations capture isn't polluted by CORS / 410 noise from
  // production endpoints. Production behavior unchanged.
  if (import.meta.env.DEV) return;
  const token = await getAccessToken().catch(() => null); // best-effort — analytics work without auth
  await fetch(`${API_BASE}/analytics/event`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      ...payload,
      appVersion: __APP_VERSION__,
      platform: "macos",
      timestamp: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(5000),
  });
}

// Convenience: track app launch (call once on boot)
export function trackLaunch() {
  trackEvent("app_launch", {
    version: __APP_VERSION__,
    locale: navigator.language,
  });
}
