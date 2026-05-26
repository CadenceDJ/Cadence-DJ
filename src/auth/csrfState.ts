/**
 * CSRF "state" parameter persistence for the OAuth flow.
 *
 * Previously this lived in `sessionStorage`, which is wiped when the app
 * quits. If the user closed Cadence before the browser redirect arrived
 * and the OS relaunched the app via `cadence://`, sessionStorage was
 * empty → the state-mismatch path fired → sign-in failed with a
 * confusing "Sign-in was blocked" error even though nothing malicious
 * happened.
 *
 * This module persists the state to `localStorage` with a short TTL
 * (5 minutes) so deep-link relaunches survive. Expired entries are
 * cleared on read, so a stale token can never satisfy a later callback.
 */

const KEY = "cadence_auth_state_v2";
const TTL_MS = 5 * 60 * 1000; // 5 minutes — enough for a typical OAuth round-trip

interface Stored {
  state: string;
  expiresAt: number;
}

export function setCsrfState(state: string): void {
  const payload: Stored = { state, expiresAt: Date.now() + TTL_MS };
  try {
    localStorage.setItem(KEY, JSON.stringify(payload));
  } catch {
    // Storage unavailable — fall through. The callback will fail the
    // state check, which is the correct safe-default behaviour.
  }
}

export function readCsrfState(): string | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Stored;
    if (
      typeof parsed?.state !== "string" ||
      typeof parsed?.expiresAt !== "number"
    ) {
      clearCsrfState();
      return null;
    }
    if (Date.now() > parsed.expiresAt) {
      clearCsrfState();
      return null;
    }
    return parsed.state;
  } catch {
    clearCsrfState();
    return null;
  }
}

export function clearCsrfState(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable; best-effort clear.
  }
}
