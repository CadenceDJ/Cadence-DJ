import { describe, expect, test } from "vitest";
import {
  scopeLabel,
  allGranted,
  type ScopeStatus,
} from "../src/components/permissionPrimerLogic";

describe("permissionPrimerLogic", () => {
  test("scopeLabel returns human label for each scope", () => {
    expect(scopeLabel("music")).toBe("Music folder");
    expect(scopeLabel("downloads")).toBe("Downloads folder");
    expect(scopeLabel("desktop")).toBe("Desktop folder");
    expect(scopeLabel("volumes")).toBe("Connected drives");
  });

  test("allGranted returns true when every scope granted", () => {
    const statuses: ScopeStatus[] = [
      { scope: "music", granted: true, error: null },
      { scope: "downloads", granted: true, error: null },
      { scope: "desktop", granted: true, error: null },
      { scope: "volumes", granted: true, error: null },
    ];
    expect(allGranted(statuses)).toBe(true);
  });

  test("allGranted returns false when any scope denied", () => {
    const statuses: ScopeStatus[] = [
      { scope: "music", granted: true, error: null },
      { scope: "downloads", granted: false, error: "Operation not permitted" },
      { scope: "desktop", granted: true, error: null },
      { scope: "volumes", granted: true, error: null },
    ];
    expect(allGranted(statuses)).toBe(false);
  });

  test("allGranted returns false on empty array (defensive)", () => {
    // An IPC failure that produced no statuses must not be treated as "granted".
    expect(allGranted([])).toBe(false);
  });
});
