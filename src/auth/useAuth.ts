// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — React hook
//
//  Subscribes to the centralized authClient and re-renders
//  when auth state changes. Exposes actions for UI binding.
// ═══════════════════════════════════════════════════════════════

import { useState, useEffect, useCallback, useMemo } from "react";
import {
  getAuthState,
  subscribeAuth,
  signIn as doSignIn,
  signInWithProvider as doSignInWithProvider,
  linkProvider as doLinkProvider,
  signOut as doSignOut,
  cancelSignIn as doCancelSignIn,
  isSignInInFlight,
} from "./authClient.ts";
import type { AuthState } from "./types.ts";

export interface UseAuthReturn {
  /** Current auth state snapshot */
  auth: Readonly<AuthState>;
  /** Start sign-in (opens browser, no-ops if already in-flight) */
  signIn: () => Promise<void>;
  /** Start OAuth sign-in with a provider (opens browser to OAuth flow) */
  signInWithProvider: (provider: "google" | "apple") => Promise<void>;
  /** Link an OAuth provider to the current account without disrupting the session */
  linkProvider: (provider: "google" | "apple") => Promise<void>;
  /** Sign out (clears state + persisted profile) */
  signOut: () => void;
  /** Cancel an in-flight sign-in */
  cancelSignIn: () => void;
  /** True if browser is open waiting for callback */
  inFlight: boolean;
}

export function useAuth(): UseAuthReturn {
  const [auth, setAuth] = useState<AuthState>(getAuthState);
  const [inFlight, setInFlight] = useState(isSignInInFlight);

  useEffect(() => {
    // Sync on mount (state may have changed between render and effect)
    setAuth(getAuthState());
    setInFlight(isSignInInFlight());
    return subscribeAuth((s) => {
      setAuth(s);
      setInFlight(isSignInInFlight());
    });
  }, []);

  const signIn      = useCallback(() => doSignIn(), []);
  const signInWithProvider = useCallback((provider: "google" | "apple") => doSignInWithProvider(provider), []);
  const linkProvider = useCallback((provider: "google" | "apple") => doLinkProvider(provider), []);
  const signOut     = useCallback(() => doSignOut(), []);
  const cancelSignIn = useCallback(() => doCancelSignIn(), []);

  return useMemo(() => ({
    auth,
    signIn,
    signInWithProvider,
    linkProvider,
    signOut,
    cancelSignIn,
    inFlight,
  }), [auth, signIn, signInWithProvider, linkProvider, signOut, cancelSignIn, inFlight]);
}
