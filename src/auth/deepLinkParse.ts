// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — Pure deep-link parsing + mismatch decision
// ═══════════════════════════════════════════════════════════════
//
// These helpers are deliberately side-effect-free: no fetch, no invoke,
// no storage mutation, no UI mutation, no Tauri calls. They exist so the
// auth deep-link logic can be unit-tested independently of the runtime
// plumbing (macOS Apple Events, tauri_plugin_deep_link, browser tabs,
// keychain, sessionStorage, network). Tested in tests/authDeepLink.test.ts.
//
// Used by handleDeepLink in src/auth/authClient.ts. Runtime behavior of
// handleDeepLink is preserved verbatim — see the call sites for any
// additional defensive checks layered on top of these pure helpers.

export interface CallbackProfile {
  id:          string;
  displayName: string;
  email?:      string;
  avatarUrl:   string | null;
}

export type AuthCallbackResult =
  | { kind: "ignored" }
  | { kind: "malformed" }
  | { kind: "error";      state: string | null; error: string }
  | { kind: "code";       state: string | null; code:  string }
  | { kind: "legacy";     state: string | null; accessToken: string; refreshToken: string | null; expiresIn: string | null; profile: CallbackProfile | null }
  | { kind: "no-payload"; state: string | null };

const ACCEPTED_PREFIXES = [
  "cadence://auth/callback",
  "cadence://oauth/callback",
];

/**
 * Parse a Cadence auth deep-link URL into a discriminated classification.
 * Mirrors the parsing logic that lived inline in handleDeepLink prior to
 * extraction. Pure: no side effects.
 *
 * Returns:
 *   { kind: "ignored" }    for non-auth URLs (anything not starting with
 *                          cadence://auth/callback or cadence://oauth/callback)
 *   { kind: "malformed" }  if URL parsing throws
 *   { kind: "error" }      if the callback carries an `error` query param
 *   { kind: "code" }       if the callback carries a `code` query param
 *                          (the new code-exchange flow)
 *   { kind: "legacy" }     if the callback carries an `access_token` query
 *                          param (legacy direct-token flow)
 *   { kind: "no-payload" } if the URL is shaped like an auth callback but
 *                          carries neither code nor tokens
 */
export function parseAuthCallback(url: string): AuthCallbackResult {
  if (!ACCEPTED_PREFIXES.some(p => url.startsWith(p))) {
    return { kind: "ignored" };
  }

  let parsed: URL;
  try {
    const normalized = url.replace("cadence://", "https://cadence.app/");
    parsed = new URL(normalized);
  } catch {
    return { kind: "malformed" };
  }

  const state = parsed.searchParams.get("state");
  const error = parsed.searchParams.get("error");
  if (error) return { kind: "error", state, error };

  const code = parsed.searchParams.get("code");
  if (code) return { kind: "code", state, code };

  const accessToken = parsed.searchParams.get("access_token");
  if (accessToken) {
    const userId = parsed.searchParams.get("user_id");
    const profile: CallbackProfile | null = userId
      ? {
          id:          userId,
          displayName: parsed.searchParams.get("user_name") || "Cadence User",
          email:       parsed.searchParams.get("user_email") || undefined,
          avatarUrl:   parsed.searchParams.get("user_avatar") || null,
        }
      : null;
    return {
      kind:         "legacy",
      state,
      accessToken,
      refreshToken: parsed.searchParams.get("refresh_token"),
      expiresIn:    parsed.searchParams.get("expires_in"),
      profile,
    };
  }

  return { kind: "no-payload", state };
}

/**
 * Decide whether a callback represents a wrong-account mismatch during
 * an active provider-link flow.
 *
 * Returns true ONLY when ALL hold:
 *   - linkInFlight === true (a link operation is in progress)
 *   - expectedUserId is a non-empty string (currently-signed-in user)
 *   - callbackUserId is a non-empty string (the user the browser returned)
 *   - the two ids differ
 *
 * Missing-id cases return false here. handleDeepLink layers an additional
 * defensive check on top of this helper to reject link callbacks whose
 * identity can't be verified — see the call sites for the exact contract.
 */
export function isWrongAccountMismatch(
  callbackUserId: string | undefined,
  expectedUserId: string | undefined,
  linkInFlight:   boolean,
): boolean {
  if (!linkInFlight)   return false;
  if (!expectedUserId) return false;
  if (!callbackUserId) return false;
  return callbackUserId !== expectedUserId;
}
