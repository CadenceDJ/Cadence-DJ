// ═══════════════════════════════════════════════════════════════
//  CADENCE AUTH — Types
// ═══════════════════════════════════════════════════════════════

export interface UserProfile {
  id:          string;
  displayName: string;
  email?:      string;
  avatarUrl:   string | null;
}

export interface TokenPayload {
  accessToken:  string;
  refreshToken: string;
  /** ISO 8601 timestamp when accessToken expires */
  expiresAt:    string;
}

export interface AuthState {
  status:       "signedOut" | "signingIn" | "signedIn";
  profile?:     UserProfile;
  /** In-memory only — never persisted to disk */
  token?:       TokenPayload;
  /** Authorization code waiting for token exchange (Chunk 2) */
  pendingCode?: string;
  lastError?:   string;
}

export type AuthListener = (state: AuthState) => void;
