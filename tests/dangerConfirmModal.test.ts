/**
 * Tests for src/components/DangerConfirmModal.tsx pure helpers.
 *
 * The DOM-level trust-contract behaviors (focus-on-Cancel, Esc routing,
 * backdrop click, Enter inside the typed-confirm input) are verified by
 * code-trace; this project does not currently run jsdom-react-testing
 * (vitest config has environment: "node"). The pure typed-confirm
 * logic IS testable, and that's where the safety invariant lives.
 */
import { describe, it, expect } from "vitest";
import {
  requiresTypedConfirm,
  typedConfirmSatisfied,
  DEFAULT_TYPED_CONFIRM_PHRASE,
  DEFAULT_TYPED_CONFIRM_THRESHOLD,
} from "../src/components/DangerConfirmModal";

describe("requiresTypedConfirm", () => {
  it("returns false at or below the default threshold", () => {
    expect(requiresTypedConfirm(0)).toBe(false);
    expect(requiresTypedConfirm(5)).toBe(false);
    expect(requiresTypedConfirm(10)).toBe(false);
  });

  it("returns true above the default threshold", () => {
    expect(requiresTypedConfirm(11)).toBe(true);
    expect(requiresTypedConfirm(100)).toBe(true);
  });

  it("respects a custom threshold", () => {
    expect(requiresTypedConfirm(3, 2)).toBe(true);
    expect(requiresTypedConfirm(2, 2)).toBe(false);
  });
});

describe("typedConfirmSatisfied", () => {
  it("matches the default phrase exactly", () => {
    expect(typedConfirmSatisfied("DELETE")).toBe(true);
    expect(typedConfirmSatisfied("delete")).toBe(false);
    expect(typedConfirmSatisfied("Delete")).toBe(false);
  });

  it("trims whitespace before comparing", () => {
    expect(typedConfirmSatisfied("  DELETE  ")).toBe(true);
    expect(typedConfirmSatisfied("\tDELETE\n")).toBe(true);
  });

  it("rejects empty input", () => {
    expect(typedConfirmSatisfied("")).toBe(false);
    expect(typedConfirmSatisfied("   ")).toBe(false);
  });

  it("rejects partial / decorated matches", () => {
    expect(typedConfirmSatisfied("DELET")).toBe(false);
    expect(typedConfirmSatisfied("DELETE!")).toBe(false);
    expect(typedConfirmSatisfied("YES DELETE")).toBe(false);
  });

  it("respects a custom phrase", () => {
    expect(typedConfirmSatisfied("REMOVE", "REMOVE")).toBe(true);
    expect(typedConfirmSatisfied("DELETE", "REMOVE")).toBe(false);
  });
});

describe("DangerConfirmModal exported constants", () => {
  it("matches the audit convention", () => {
    expect(DEFAULT_TYPED_CONFIRM_PHRASE).toBe("DELETE");
    expect(DEFAULT_TYPED_CONFIRM_THRESHOLD).toBe(10);
  });
});
