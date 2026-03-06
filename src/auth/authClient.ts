// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — Centralized auth client (single source of truth)
// ═══════════════════════════════════════════════════════════════

import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { AuthState, AuthListener, TokenPayload, UserProfile } from "./types.ts";
import { fetchEntitlements, resetEntitlements, initEntitlements } from "./entitlements.ts";

// ── Configuration ────────────────────────────────────────────
const CADENCE_DOMAIN   = "https://cadencedj.com";
const LOGIN_URL        = `${CADENCE_DOMAIN}/login?client=cadence-desktop`;
const REFRESH_URL      = `${CADENCE_DOMAIN}/api/auth/refresh`;
const PROFILE_KEY      = "cadence_auth_profile";
const REFRESH_KEY      = "cadence_refresh_token";

// ── Module-level state (singleton) ───────────────────────────
let state: AuthState = { status: "signedOut" };
const listeners = new Set<AuthListener>();
let listenerInitialized = false;

// Track whether user explicitly clicked "Sign in" (vs background refresh)
let browserSignInActive = false;

// ── Helpers ──────────────────────────────────────────────────

function notify() {
  for (const fn of listeners) {
    try { fn(state); } catch { /* listener errors are non-fatal */ }
  }
}

function setState(next: AuthState) {
  state = next;
  notify();
}

function persistProfile(profile: UserProfile | undefined) {
  try {
    if (profile) localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    else localStorage.removeItem(PROFILE_KEY);
  } catch { /* non-fatal */ }
}

function loadCachedProfile(): UserProfile | undefined {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as UserProfile;
  } catch { /* non-fatal */ }
  return undefined;
}

function persistRefreshToken(token: string) {
  try { localStorage.setItem(REFRESH_KEY, token); } catch { /* non-fatal */ }
}

function loadRefreshToken(): string | null {
  try { return localStorage.getItem(REFRESH_KEY); } catch { return null; }
}

function clearRefreshToken() {
  try { localStorage.removeItem(REFRESH_KEY); } catch { /* non-fatal */ }
}

// ── Token refresh ────────────────────────────────────────────

async function refreshAccessToken(): Promise<boolean> {
  const refreshToken = loadRefreshToken();
  if (!refreshToken) return false;

  try {
    const res = await fetch(REFRESH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      clearRefreshToken();
      return false;
    }

    const data = await res.json();
    const expiresAt = new Date(Date.now() + (data.expiresIn ?? 3600) * 1000).toISOString();

    const profile: UserProfile | undefined = data.user
      ? { id: data.user.id, displayName: data.user.name || "Cadence User", avatarUrl: null }
      : state.profile;

    persistProfile(profile);

    setState({
      status: "signedIn",
      token: { accessToken: data.accessToken, refreshToken, expiresAt },
      profile,
    });

    fetchEntitlements().catch(() => {});
    return true;
  } catch {
    return false;
  }
}

// ── Deep-link callback handler ───────────────────────────────

function handleDeepLink(url: string) {
  if (
    !url.startsWith("cadence://auth/callback") &&
    !url.startsWith("cadence://oauth/callback")
  ) {
    return; // Not for us
  }

  console.log("[auth] Deep link received:", url);

  try {
    const normalized = url.replace("cadence://", "https://cadence.app/");
    const parsed = new URL(normalized);
    const error = parsed.searchParams.get("error");

    if (error) {
      browserSignInActive = false;
      setState({ status: "signedOut", lastError: error });
      return;
    }

    const accessToken  = parsed.searchParams.get("access_token");
    const refreshToken = parsed.searchParams.get("refresh_token");
    const expiresIn    = parsed.searchParams.get("expires_in");

    if (accessToken && refreshToken) {
      const expiresAt = expiresIn
        ? new Date(Date.now() + Number(expiresIn) * 1000).toISOString()
        : new Date(Date.now() + 3600 * 1000).toISOString();

      const token: TokenPayload = { accessToken, refreshToken, expiresAt };

      const profile: UserProfile | undefined = parsed.searchParams.get("user_id")
        ? {
            id:          parsed.searchParams.get("user_id")!,
            displayName: parsed.searchParams.get("user_name") || "Cadence User",
            avatarUrl:   parsed.searchParams.get("user_avatar") || null,
          }
        : undefined;

      persistRefreshToken(refreshToken);
      persistProfile(profile);
      browserSignInActive = false;

      setState({ status: "signedIn", token, profile });
      fetchEntitlements().catch((err) => {
        console.error("[auth] fetchEntitlements after sign-in failed:", err);
      });

      // Close the browser auth tab and bring app to front
      invoke("close_browser_auth_tab").catch(() => {});
      getCurrentWindow().setFocus().catch(() => {});
      getCurrentWindow().unminimize().catch(() => {});

      console.log("[auth] Sign-in complete via deep link");
      return;
    }

    const code = parsed.searchParams.get("code");
    if (code) {
      browserSignInActive = false;
      setState({ status: "signedOut", pendingCode: code });
      return;
    }

    browserSignInActive = false;
    setState({ status: "signedOut", lastError: "No code or tokens in callback" });
  } catch {
    browserSignInActive = false;
    setState({ status: "signedOut", lastError: "Failed to parse auth callback" });
  }
}

// ── Public API ───────────────────────────────────────────────

/**
 * Initialize the deep-link listener. Call once at app startup.
 */
export function initAuthListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;

  initEntitlements();

  // Restore cached profile for fast first-paint
  const cached = loadCachedProfile();
  if (cached) {
    const storedRefresh = loadRefreshToken();
    if (storedRefresh) {
      // Show cached profile immediately, refresh in background
      // Use "signedOut" with profile — NOT "signingIn" (that blocks UI)
      state = { status: "signedOut", profile: cached };

      refreshAccessToken().then((ok) => {
        if (!ok && state.status !== "signedIn") {
          setState({ status: "signedOut", profile: cached });
        }
      }).catch(() => {
        setState({ status: "signedOut", profile: cached });
      });
    } else {
      state = { status: "signedOut", profile: cached };
    }
  }

  listen<string>("deep-link-oauth", (event) => {
    handleDeepLink(event.payload);
  });
}

/**
 * Open the browser to sign in. Uses macOS `open` command via Rust.
 */
export async function signIn() {
  browserSignInActive = true;
  setState({ status: "signingIn" });

  console.log("[auth] Opening:", LOGIN_URL);

  try {
    await invoke("open_url_fallback", { url: LOGIN_URL });
    console.log("[auth] Browser opened");
  } catch (err) {
    console.error("[auth] Failed to open browser:", err);
    browserSignInActive = false;
    setState({ status: "signedOut", lastError: "Failed to open browser" });
    return;
  }

  // Auto-reset after 90s if callback never arrives
  setTimeout(() => {
    if (browserSignInActive) {
      console.log("[auth] Sign-in timed out");
      browserSignInActive = false;
      if (state.status === "signingIn") {
        setState({ status: "signedOut" });
      }
    }
  }, 90_000);
}

/**
 * Cancel an in-flight sign-in.
 */
export function cancelSignIn() {
  browserSignInActive = false;
  if (state.status === "signingIn") {
    setState({ status: "signedOut" });
  }
}

/**
 * Sign out: clear everything.
 */
export function signOut() {
  browserSignInActive = false;
  persistProfile(undefined);
  clearRefreshToken();
  resetEntitlements();
  setState({ status: "signedOut" });
}

/**
 * Get current auth state snapshot.
 */
export function getAuthState(): Readonly<AuthState> {
  return state;
}

/**
 * Subscribe to auth state changes. Returns unsubscribe function.
 */
export function subscribeAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/**
 * True only when the user clicked sign-in and browser is open.
 */
export function isSignInInFlight(): boolean {
  return browserSignInActive;
}

/**
 * Get current access token, auto-refreshing if expired.
 */
export async function getAccessToken(): Promise<string | null> {
  if (state.status !== "signedIn" || !state.token) return null;

  const expiresAt = new Date(state.token.expiresAt).getTime();
  if (Date.now() >= expiresAt - 60_000) {
    const ok = await refreshAccessToken();
    if (!ok) return null;
  }

  return state.token?.accessToken ?? null;
}
