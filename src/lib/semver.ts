/**
 * Shared semver comparison utility.
 * Returns -1 if a < b, 0 if equal, 1 if a > b.
 */
export function compareSemver(a: string, b: string): number {
  // Strip pre-release suffixes (e.g., "0.9.0-alpha" → "0.9.0")
  const clean = (v: string) => v.replace(/-.*$/, "");
  const pa = clean(a).split(".").map(Number);
  const pb = clean(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const av = pa[i] ?? 0;
    const bv = pb[i] ?? 0;
    if (isNaN(av) || isNaN(bv)) continue;
    if (av > bv) return 1;
    if (av < bv) return -1;
  }
  // Pre-release < release (e.g., 0.9.0-alpha < 0.9.0)
  const aHasPre = a.includes("-");
  const bHasPre = b.includes("-");
  if (aHasPre && !bHasPre) return -1;
  if (!aHasPre && bHasPre) return 1;
  return 0;
}
