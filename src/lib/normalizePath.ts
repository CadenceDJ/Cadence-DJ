/**
 * Canonical path normalization for Cadence.
 * Mirrors the Rust normalize_path() in src-tauri/src/lib.rs.
 *
 * Handles: file:// URLs, percent-encoding, backslashes, case,
 * whitespace, surrounding quotes, and repeated slashes.
 */
export function normalizePath(p: string | undefined | null): string {
  if (!p) return "";

  // 1. Trim whitespace + surrounding quotes
  let s = p.trim().replace(/^["']|["']$/g, "");
  if (!s) return "";

  // 2. Strip file:// URL scheme
  if (s.startsWith("file://localhost")) {
    s = s.slice("file://localhost".length);
  } else if (s.startsWith("file:///")) {
    s = s.slice("file://".length); // keep the leading /
  }

  // 3. Percent-decode
  try {
    s = decodeURIComponent(s);
  } catch {
    // If decoding fails (malformed %), keep as-is
  }

  // 4. Backslashes → forward slashes
  s = s.replace(/\\/g, "/");

  // 5. Collapse repeated slashes (keep leading /)
  s = s.replace(/\/{2,}/g, "/");

  // 6. Lowercase (macOS is case-insensitive)
  return s.toLowerCase();
}
