// ═══════════════════════════════════════════════════════════════
//  AUTH DEEP-LINK — pure parser + mismatch decision unit tests
// ═══════════════════════════════════════════════════════════════
//
// Covers src/auth/deepLinkParse.ts. These tests prove the parsing logic
// and wrong-account mismatch decision used by handleDeepLink in
// src/auth/authClient.ts. Together they form the partial A1 escape valve:
// notarized-RC validation now only needs to confirm deep-link plumbing
// (macOS Apple Event delivery, tauri_plugin_deep_link, single_instance
// focus, browser-tab close) — the logic itself is verified here.

import { describe, expect, it } from "vitest";
import {
  parseAuthCallback,
  isWrongAccountMismatch,
} from "../src/auth/deepLinkParse";

describe("parseAuthCallback", () => {
  describe("ignored URLs", () => {
    it("returns ignored for non-cadence URLs", () => {
      expect(parseAuthCallback("https://example.com/foo")).toEqual({ kind: "ignored" });
    });

    it("returns ignored for cadence:// URLs that aren't auth callbacks", () => {
      expect(parseAuthCallback("cadence://settings")).toEqual({ kind: "ignored" });
      expect(parseAuthCallback("cadence://library/track/123")).toEqual({ kind: "ignored" });
    });

    it("returns ignored for empty string", () => {
      expect(parseAuthCallback("")).toEqual({ kind: "ignored" });
    });
  });

  describe("malformed-resilience", () => {
    // The "malformed" branch in parseAuthCallback exists as defensive code
    // for any input where `new URL(normalized)` throws. In practice the
    // host is always rewritten to cadence.app and node's URL parser is
    // lenient on the rest, so the branch is rarely hit. These tests verify
    // the parser stays robust on weird-but-prefixed inputs rather than
    // trying to construct a guaranteed-throw input.
    it("does not throw on prefixed input with unusual path characters", () => {
      expect(() =>
        parseAuthCallback("cadence://auth/callback?x=%E0&y=hello%20world"),
      ).not.toThrow();
    });

    it("does not throw on prefixed input with empty query value", () => {
      expect(() => parseAuthCallback("cadence://auth/callback?code=")).not.toThrow();
    });
  });

  describe("error callbacks", () => {
    it("captures the error param with state on cadence://auth/callback", () => {
      expect(
        parseAuthCallback("cadence://auth/callback?error=access_denied&state=abc"),
      ).toEqual({ kind: "error", state: "abc", error: "access_denied" });
    });

    it("captures the error param with state on cadence://oauth/callback", () => {
      expect(
        parseAuthCallback("cadence://oauth/callback?error=invalid_grant&state=xyz"),
      ).toEqual({ kind: "error", state: "xyz", error: "invalid_grant" });
    });

    it("captures error with null state when state param missing", () => {
      expect(
        parseAuthCallback("cadence://auth/callback?error=server_error"),
      ).toEqual({ kind: "error", state: null, error: "server_error" });
    });
  });

  describe("code-exchange callbacks", () => {
    it("extracts code and state from cadence://auth/callback", () => {
      expect(
        parseAuthCallback("cadence://auth/callback?code=otc-12345&state=abc"),
      ).toEqual({ kind: "code", state: "abc", code: "otc-12345" });
    });

    it("extracts code and state from cadence://oauth/callback (provider link)", () => {
      expect(
        parseAuthCallback("cadence://oauth/callback?code=otc-67890&state=xyz"),
      ).toEqual({ kind: "code", state: "xyz", code: "otc-67890" });
    });

    it("returns code with null state when state missing", () => {
      expect(
        parseAuthCallback("cadence://auth/callback?code=otc-1"),
      ).toEqual({ kind: "code", state: null, code: "otc-1" });
    });
  });

  describe("legacy-token callbacks", () => {
    it("extracts tokens and full profile when user_id is present", () => {
      const url =
        "cadence://auth/callback?access_token=at-1&refresh_token=rt-1&expires_in=3600&state=abc"
        + "&user_id=user-a&user_name=Alice%20Cadence&user_email=alice%40example.com&user_avatar=https%3A%2F%2Fimg%2Fa.png";
      expect(parseAuthCallback(url)).toEqual({
        kind:         "legacy",
        state:        "abc",
        accessToken:  "at-1",
        refreshToken: "rt-1",
        expiresIn:    "3600",
        profile: {
          id:          "user-a",
          displayName: "Alice Cadence",
          email:       "alice@example.com",
          avatarUrl:   "https://img/a.png",
        },
      });
    });

    it("returns null profile when access_token is present but user_id is missing", () => {
      const url =
        "cadence://auth/callback?access_token=at-2&refresh_token=rt-2&expires_in=3600&state=abc";
      expect(parseAuthCallback(url)).toEqual({
        kind:         "legacy",
        state:        "abc",
        accessToken:  "at-2",
        refreshToken: "rt-2",
        expiresIn:    "3600",
        profile:      null,
      });
    });

    it("falls back to default displayName when user_name is missing", () => {
      const url =
        "cadence://auth/callback?access_token=at-3&refresh_token=rt-3&expires_in=3600&state=abc&user_id=user-b";
      const result = parseAuthCallback(url);
      expect(result.kind).toBe("legacy");
      if (result.kind !== "legacy") return;
      expect(result.profile).toEqual({
        id:          "user-b",
        displayName: "Cadence User",
        email:       undefined,
        avatarUrl:   null,
      });
    });

    it("returns null refresh_token and expires_in when those params are absent", () => {
      const url = "cadence://auth/callback?access_token=at-4&state=abc&user_id=user-c";
      const result = parseAuthCallback(url);
      expect(result.kind).toBe("legacy");
      if (result.kind !== "legacy") return;
      expect(result.refreshToken).toBeNull();
      expect(result.expiresIn).toBeNull();
    });
  });

  describe("no-payload callbacks", () => {
    it("returns no-payload when neither code nor access_token is present", () => {
      expect(
        parseAuthCallback("cadence://auth/callback?state=abc"),
      ).toEqual({ kind: "no-payload", state: "abc" });
    });

    it("returns no-payload with null state when state also missing", () => {
      expect(
        parseAuthCallback("cadence://auth/callback"),
      ).toEqual({ kind: "no-payload", state: null });
    });
  });
});

describe("isWrongAccountMismatch", () => {
  it("returns true when linking and ids differ", () => {
    expect(isWrongAccountMismatch("user-b", "user-a", true)).toBe(true);
  });

  it("returns false when not linking, regardless of ids", () => {
    expect(isWrongAccountMismatch("user-b", "user-a", false)).toBe(false);
    expect(isWrongAccountMismatch(undefined, "user-a", false)).toBe(false);
    expect(isWrongAccountMismatch("user-a", "user-a", false)).toBe(false);
  });

  it("returns false when expected user is missing", () => {
    expect(isWrongAccountMismatch("user-b", undefined, true)).toBe(false);
    expect(isWrongAccountMismatch("user-b", "", true)).toBe(false);
  });

  it("returns false when callback user is missing", () => {
    expect(isWrongAccountMismatch(undefined, "user-a", true)).toBe(false);
    expect(isWrongAccountMismatch("", "user-a", true)).toBe(false);
  });

  it("returns false when both ids match", () => {
    expect(isWrongAccountMismatch("user-a", "user-a", true)).toBe(false);
  });
});
