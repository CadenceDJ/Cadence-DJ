// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — Centralized auth client (single source of truth)
//
//  Chunk 1: deep-link wiring + stub token handling + state mgmt.
//  Chunk 2/3 will add real POST /oauth/token exchange + keychain.
// ═══════════════════════════════════════════════════════════════

import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { AuthState, AuthListener, TokenPayload, UserProfile } from "./types.ts";

// ── Configuration ────────────────────────────────────────────
const CADENCE_DOMAIN   = "https://cadence.app";
const OAUTH_START_URL  = `${CADENCE_DOMAIN}/oauth/start?client=cadence-desktop`;
const PROFILE_KEY      = "cadence_auth_profile";

// ── Module-level state (singleton) ───────────────────────────
let state: AuthState = { status: "signedOut" };
const listeners = new Set<AuthListener>();
let listenerInitialized = false;

// ── Helpers ──────────────────────────────────────────────────

function notify() {
  for (const fn of listeners) {
    try { fn(state); } catch { /* listener errors are non-fatal */ }
  }
}

function setState(patch: Partial<AuthState>) {
  state = { ...state, ...patch };
  notify();
}

/**
 * Persist non-sensitive profile data in localStorage for quick
 * rendering on next launch. Tokens are NEVER persisted here.
 */
function persistProfile(profile: UserProfile | undefined) {
  try {
    if (profile) {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    } else {
      localStorage.removeItem(PROFILE_KEY);
    }
  } catch { /* storage errors are non-fatal */ }
}

/**
 * Load cached profile from localStorage (fast first-paint).
 * Does NOT restore tokens — those require refresh flow (Chunk 2/3).
 */
function loadCachedProfile(): UserProfile | undefined {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) return JSON.parse(raw) as UserProfile;
  } catch { /* parse errors are non-fatal */ }
  return undefined;
}

/**
 * Persist refresh token. Currently in-memory only.
 * Chunk 5 will swap this to OS keychain via Tauri plugin.
 */
function persistRefreshToken(_token: string) {
  // TODO(Chunk 5): store in OS keychain via tauri-plugin-keychain
  // For now, token lives only in module-level `state.token`.
}

/**
 * Load refresh token from secure storage.
 * Returns null until keychain integration is added.
 */
function loadRefreshToken(): string | null {
  // TODO(Chunk 5): read from OS keychain
  return null;
}

// ── Deep-link callback handler ───────────────────────────────

function handleDeepLink(url: string) {
  // Only handle Cadence auth callbacks, not Spotify/SoundCloud ones
  // Accepted: cadence://auth/callback?...  OR  cadence://oauth/callback?...
  if (
    !url.startsWith("cadence://auth/callback") &&
    !url.startsWith("cadence://oauth/callback")
  ) {
    return; // Not for us — let StoresPanel handle it
  }

  try {
    // Parse using a fake base (custom schemes need this)
    const normalized = url.replace("cadence://", "https://cadence.app/");
    const parsed     = new URL(normalized);
    const error      = parsed.searchParams.get("error");

    if (error) {
      setState({ status: "signedOut", lastError: error, pendingCode: undefined });
      return;
    }

    // Case 1: website sent tokens directly (implicit/hybrid flow)
    const accessToken  = parsed.searchParams.get("access_token");
    const refreshToken = parsed.searchParams.get("refresh_token");
    const expiresIn    = parsed.searchParams.get("expires_in");

    if (accessToken && refreshToken) {
      const expiresAt = expiresIn
        ? new Date(Date.now() + Number(expiresIn) * 1000).toISOString()
        : new Date(Date.now() + 3600 * 1000).toISOString(); // default 1h

      const tokenPayload: TokenPayload = { accessToken, refreshToken, expiresAt };

      // Extract profile from params if provided
      const profile: UserProfile | undefined = parsed.searchParams.get("user_id")
        ? {
            id:          parsed.searchParams.get("user_id")!,
            displayName: parsed.searchParams.get("user_name") || "Cadence User",
            avatarUrl:   parsed.searchParams.get("user_avatar") || null,
          }
        : undefined;

      persistRefreshToken(refreshToken);
      persistProfile(profile);

      setState({
        status:      "signedIn",
        token:       tokenPayload,
        profile,
        pendingCode: undefined,
        lastError:   undefined,
      });
      return;
    }

    // Case 2: website sent authorization code (standard OAuth flow)
    const code = parsed.searchParams.get("code");
    if (code) {
      // Store code as pending — real exchange happens in Chunk 2/3
      setState({
        status:      "signedOut",
        pendingCode: code,
        lastError:   undefined,
      });
      return;
    }

    // Neither tokens nor code — unexpected
    setState({ status: "signedOut", lastError: "No code or tokens in callback" });
  } catch {
    setState({ status: "signedOut", lastError: "Failed to parse auth callback" });
  }
}

// ── Public API ───────────────────────────────────────────────

/**
 * Initialize the deep-link listener. Call once at app startup.
 * Safe to call multiple times — only registers once.
 */
export function initAuthListener() {
  if (listenerInitialized) return;
  listenerInitialized = true;

  // Restore cached profile for fast first-paint
  const cached = loadCachedProfile();
  if (cached) {
    // Check if we have a stored refresh token to silently restore
    const storedRefresh = loadRefreshToken();
    if (storedRefresh) {
      // TODO(Chunk 2/3): silently refresh and fetch profile
      state = { status: "signedOut", profile: cached };
    } else {
      // Profile cached but no refresh token — show as signed out
      // but keep profile for "previously signed in as..." hint
      state = { status: "signedOut", profile: cached };
    }
  }

  // Listen for ALL deep links (same event StoresPanel uses)
  listen<string>("deep-link-oauth", (event) => {
    handleDeepLink(event.payload);
  });
}

/**
 * Start the sign-in flow by opening the Cadence website.
 * No-ops if already signing in (prevents double browser tabs).
 */
export async function signIn() {
  if (state.status === "signingIn") return; // double-open guard

  setState({ status: "signingIn", lastError: undefined, pendingCode: undefined });

  try {
    await openUrl(OAUTH_START_URL);
  } catch {
    setState({ status: "signedOut", lastError: "Failed to open browser" });
  }
}

/**
 * Sign out: clear all auth state and persisted profile.
 */
export function signOut() {
  persistProfile(undefined);
  state = { status: "signedOut" };
  notify();
}

/**
 * Get current auth state snapshot (read-only).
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
 * Check if a sign-in flow is currently in progress.
 */
export function isSignInInFlight(): boolean {
  return state.status === "signingIn";
}
