// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — Centralized auth client (single source of truth)
// ═══════════════════════════════════════════════════════════════

import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { AuthState, AuthListener, TokenPayload, UserProfile } from "./types.ts";
import { fetchEntitlements, resetEntitlements, initEntitlements } from "./entitlements.ts";

import { CADENCE_DOMAIN, API_BASE } from "../config.ts";

// ── Configuration ────────────────────────────────────────────
const IS_DEV = import.meta.env.DEV;
const LOGIN_URL        = IS_DEV
  ? `${CADENCE_DOMAIN}/login?client=cadence-desktop&dev=1`
  : `${CADENCE_DOMAIN}/login?client=cadence-desktop`;
const REFRESH_URL      = `${API_BASE}/auth/refresh`;
const PROFILE_KEY      = "cadence_auth_profile";
const REFRESH_KEY      = "cadence_refresh_token";

// ── Module-level state (singleton) ───────────────────────────
let state: AuthState = { status: "signedOut" };
const listeners = new Set<AuthListener>();
let listenerInitialized = false;

// Track whether user explicitly clicked "Sign in" (vs background refresh)
let browserSignInActive = false;
let signInTimeoutId: ReturnType<typeof setTimeout> | null = null;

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

// Refresh token stored in localStorage.
// (Keychain was removed — unsigned apps trigger macOS password prompts.)

async function persistRefreshToken(token: string) {
  try { localStorage.setItem(REFRESH_KEY, token); } catch {} // best-effort
  // Clean up old sessionStorage if present
  try { sessionStorage.removeItem(REFRESH_KEY); } catch {} // best-effort
}

async function loadRefreshToken(): Promise<string | null> {
  try {
    const local = localStorage.getItem(REFRESH_KEY);
    if (local) return local;
    // Migrate from sessionStorage if present
    const session = sessionStorage.getItem(REFRESH_KEY);
    if (session) {
      try { localStorage.setItem(REFRESH_KEY, session); } catch {} // best-effort
      try { sessionStorage.removeItem(REFRESH_KEY); } catch {} // best-effort
      return session;
    }
  } catch {} // best-effort localStorage read
  // Migrate from keychain if user had tokens stored there
  try {
    const val = await invoke<string | null>("keychain_load", { key: "refresh_token" });
    if (val) {
      try { localStorage.setItem(REFRESH_KEY, val); } catch {} // best-effort
      // Clean up keychain entry
      invoke("keychain_delete", { key: "refresh_token" }).catch(() => {}); // best-effort cleanup
      return val;
    }
  } catch {} // best-effort keychain migration
  return null;
}

async function clearRefreshToken() {
  try { localStorage.removeItem(REFRESH_KEY); } catch {} // best-effort
  try { sessionStorage.removeItem(REFRESH_KEY); } catch {} // best-effort
  // Also clear keychain in case old token exists there
  invoke("keychain_delete", { key: "refresh_token" }).catch(() => {}); // best-effort cleanup
}

// ── Token refresh ────────────────────────────────────────────

let refreshPromise: Promise<boolean> | null = null;

async function refreshAccessToken(): Promise<boolean> {
  // Dedup: if a refresh is already in flight, wait for it
  if (refreshPromise) return refreshPromise;
  refreshPromise = doRefreshAccessToken();
  try { return await refreshPromise; } finally { refreshPromise = null; }
}

async function doRefreshAccessToken(): Promise<boolean> {
  const refreshToken = await loadRefreshToken();
  if (!refreshToken) return false;

  try {
    const res = await fetch(REFRESH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      clearRefreshToken().catch(e => console.error("[auth] clearRefreshToken failed:", e));
      return false;
    }

    const data = await res.json();

    if (!data.accessToken || typeof data.accessToken !== "string") {
      if (import.meta.env.DEV) console.warn("[auth] refresh response missing accessToken");
      return false;
    }

    const expNum = Number(data.expiresIn ?? 3600);
    if (isNaN(expNum) || expNum <= 0) {
      if (import.meta.env.DEV) console.warn("[auth] invalid expiresIn in refresh:", data.expiresIn);
      return false;
    }
    const expiresAt = new Date(Date.now() + expNum * 1000).toISOString();

    const profile: UserProfile | undefined = data.user
      ? { id: data.user.id, displayName: data.user.name || "Cadence User", avatarUrl: data.user.avatarUrl || null }
      : state.profile;

    const activeRefreshToken = data.refreshToken ?? refreshToken;
    persistProfile(profile);
    // Don't block on keychain — persist in background
    persistRefreshToken(activeRefreshToken).catch(e => console.error("[auth] persist refresh token failed:", e));

    setState({
      status: "signedIn",
      token: { accessToken: data.accessToken, refreshToken: activeRefreshToken, expiresAt },
      profile,
    });

    fetchEntitlements().catch(e => console.error("[auth] fetchEntitlements failed after refresh:", e));
    return true;
  } catch (e) {
    console.error("[auth] token refresh failed:", e);
    return false;
  }
}

// ── Deep-link callback handler ───────────────────────────────

async function handleDeepLink(url: string) {
  if (import.meta.env.DEV) console.warn("[auth] handleDeepLink called with:", url);

  if (
    !url.startsWith("cadence://auth/callback") &&
    !url.startsWith("cadence://oauth/callback")
  ) {
    if (import.meta.env.DEV) console.warn("[auth] URL not recognized, ignoring");
    return; // Not for us
  }

  try {
    const normalized = url.replace("cadence://", "https://cadence.app/");
    const parsed = new URL(normalized);
    // Verify state parameter to prevent CSRF
    const storedState = sessionStorage.getItem("cadence_auth_state");
    const returnedState = parsed.searchParams.get("state");
    if (!storedState || !returnedState || storedState !== returnedState) {
      if (import.meta.env.DEV) console.warn("[auth] state mismatch or missing — possible CSRF, ignoring callback");
      return;
    }
    sessionStorage.removeItem("cadence_auth_state");

    const error = parsed.searchParams.get("error");

    if (error) {
      if (import.meta.env.DEV) console.warn("[auth] callback error:", error);
      browserSignInActive = false;
      setState({ status: "signedOut", lastError: error });
      return;
    }

    const accessToken  = parsed.searchParams.get("access_token");
    const refreshToken = parsed.searchParams.get("refresh_token");
    const expiresIn    = parsed.searchParams.get("expires_in");

    if (import.meta.env.DEV) console.warn("[auth] tokens present:", { hasAccess: !!accessToken, hasRefresh: !!refreshToken, expiresIn });

    if (accessToken && refreshToken) {
      const expNum = Number(expiresIn);
      if (expiresIn && (isNaN(expNum) || expNum <= 0)) {
        if (import.meta.env.DEV) console.warn("[auth] invalid expires_in:", expiresIn);
        browserSignInActive = false;
        setState({ status: "signedOut", lastError: "Invalid auth response" });
        return;
      }
      const expiresAt = expiresIn && expNum > 0
        ? new Date(Date.now() + expNum * 1000).toISOString()
        : new Date(Date.now() + 3600 * 1000).toISOString();

      const token: TokenPayload = { accessToken, refreshToken, expiresAt };

      const profile: UserProfile | undefined = parsed.searchParams.get("user_id")
        ? {
            id:          parsed.searchParams.get("user_id")!,
            displayName: parsed.searchParams.get("user_name") || "Cadence User",
            avatarUrl:   parsed.searchParams.get("user_avatar") || null,
          }
        : undefined;
      persistProfile(profile);
      browserSignInActive = false;

      if (import.meta.env.DEV) console.warn("[auth] Setting state to signedIn, profile:", profile);
      setState({ status: "signedIn", token, profile });

      // Persist refresh token in background — don't block sign-in on keychain
      persistRefreshToken(refreshToken).catch(e => console.error("[auth] persist refresh token failed:", e));
      fetchEntitlements().catch(e => console.error("[auth] fetchEntitlements failed after sign-in:", e));

      // Close the browser auth tab and bring app to front
      invoke("close_browser_auth_tab").catch(() => {}); // best-effort
      getCurrentWindow().setFocus().catch(() => {}); // best-effort
      getCurrentWindow().unminimize().catch(() => {}); // best-effort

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

  initEntitlements().catch(e => {
    if (import.meta.env.DEV) console.warn("[auth] initEntitlements failed:", e);
  });

  // Restore cached profile for fast first-paint
  const cached = loadCachedProfile();
  if (import.meta.env.DEV) console.log("[auth] cached profile:", cached ? cached.displayName : "none");
  if (cached) {
    // Show cached profile immediately while checking keychain in background
    state = { status: "signedOut", profile: cached };

    loadRefreshToken().then((storedRefresh) => {
      if (import.meta.env.DEV) console.log("[auth] stored refresh token:", storedRefresh ? "present" : "missing");
      if (storedRefresh) {
        refreshAccessToken().then((ok) => {
          if (import.meta.env.DEV) console.log("[auth] refresh result:", ok);
          if (!ok && state.status !== "signedIn") {
            setState({ status: "signedOut", profile: cached });
          }
        }).catch((e) => {
          if (import.meta.env.DEV) console.warn("[auth] refresh error:", e);
          setState({ status: "signedOut", profile: cached });
        });
      }
    }).catch(e => console.error("[auth] loadRefreshToken failed:", e));
  } else {
    if (import.meta.env.DEV) console.log("[auth] no cached profile, user needs to sign in");
  }

  listen<string>("deep-link-oauth", (event) => {
    if (import.meta.env.DEV) console.warn("[auth] deep-link-oauth event received:", event.payload);
    handleDeepLink(event.payload);
  }).then(() => {
    if (import.meta.env.DEV) console.warn("[auth] deep-link-oauth listener registered");
  }).catch((e) => {
    if (import.meta.env.DEV) console.error("[auth] Failed to register deep-link listener:", e);
  });

  // Dev-mode fallback: poll Rust backend for auth callback data
  // (in case the Tauri event system doesn't deliver the event)
  if (import.meta.env.DEV) {
    const pollInterval = setInterval(async () => {
      try {
        const url = await invoke<string | null>("poll_auth_callback");
        if (url) {
          if (import.meta.env.DEV) console.warn("[auth] Found auth callback via polling fallback:", url);
          handleDeepLink(url);
        }
      } catch { /* ignore */ }
    }, 500);
    // Stop polling after 5 minutes
    setTimeout(() => clearInterval(pollInterval), 300_000);
  }
}

/**
 * Open the browser to sign in. Uses macOS `open` command via Rust.
 */
export async function signIn() {
  browserSignInActive = true;
  setState({ status: "signingIn" });

  const state_param = crypto.randomUUID();
  sessionStorage.setItem("cadence_auth_state", state_param);
  const loginUrlWithState = `${LOGIN_URL}&state=${state_param}`;

  try {
    await invoke("open_url_fallback", { url: loginUrlWithState });
  } catch {
    browserSignInActive = false;
    setState({ status: "signedOut", lastError: "Failed to open browser" });
    return;
  }

  // Auto-reset after 30s if callback never arrives
  if (signInTimeoutId) clearTimeout(signInTimeoutId);
  signInTimeoutId = setTimeout(() => {
    signInTimeoutId = null;
    if (browserSignInActive) {
      browserSignInActive = false;
      if (state.status === "signingIn") {
        setState({ status: "signedOut" });
      }
    }
  }, 30_000);
}

/**
 * Open the browser to sign in with an OAuth provider (Google or Apple).
 * The website login page handles the OAuth flow and redirects back via deep link.
 */
export async function signInWithProvider(provider: "google" | "apple") {
  browserSignInActive = true;
  setState({ status: "signingIn" });

  const state_param = crypto.randomUUID();
  sessionStorage.setItem("cadence_auth_state", state_param);
  const providerUrl = `${LOGIN_URL}&provider=${provider}&state=${state_param}`;

  try {
    await invoke("open_url_fallback", { url: providerUrl });
  } catch {
    browserSignInActive = false;
    setState({ status: "signedOut", lastError: "Failed to open browser" });
    return;
  }

  // Auto-reset after 60s for OAuth (longer than email/password since it involves external provider)
  if (signInTimeoutId) clearTimeout(signInTimeoutId);
  signInTimeoutId = setTimeout(() => {
    signInTimeoutId = null;
    if (browserSignInActive) {
      browserSignInActive = false;
      if (state.status === "signingIn") {
        setState({ status: "signedOut" });
      }
    }
  }, 60_000);
}

/**
 * Cancel an in-flight sign-in.
 */
export function cancelSignIn() {
  browserSignInActive = false;
  if (signInTimeoutId) { clearTimeout(signInTimeoutId); signInTimeoutId = null; }
  if (state.status === "signingIn") {
    setState({ status: "signedOut" });
  }
}

/**
 * Sign out: revoke server-side token, then clear everything locally.
 */
export async function signOut() {
  browserSignInActive = false;
  if (signInTimeoutId) { clearTimeout(signInTimeoutId); signInTimeoutId = null; }

  // Revoke the refresh token server-side so it can't be reused
  const refreshToken = await loadRefreshToken();
  if (refreshToken) {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
    } catch {
      // Best-effort — don't block logout on network failure
    }
  }

  persistProfile(undefined);
  await clearRefreshToken();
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
