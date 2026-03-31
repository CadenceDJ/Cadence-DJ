// Camelot Wheel mapping from musical key to Camelot notation
const KEY_TO_CAMELOT: Record<string, string> = {
  // Minor keys (A wheel)
  "Abm": "1A", "G#m": "1A",
  "Ebm": "2A", "D#m": "2A",
  "Bbm": "3A", "A#m": "3A",
  "Fm":  "4A",
  "Cm":  "5A",
  "Gm":  "6A",
  "Dm":  "7A",
  "Am":  "8A",
  "Em":  "9A",
  "Bm":  "10A",
  "F#m": "11A", "Gbm": "11A",
  "C#m": "12A", "Dbm": "12A",
  // Major keys (B wheel)
  "Ab":  "1B", "G#":  "1B",
  "Eb":  "2B", "D#":  "2B",
  "Bb":  "3B", "A#":  "3B",
  "F":   "4B",
  "C":   "5B",
  "G":   "6B",
  "D":   "7B",
  "A":   "8B",
  "E":   "9B",
  "B":   "10B",
  "F#":  "11B", "Gb":  "11B",
  "C#":  "12B", "Db":  "12B",
};

// Color per Camelot position — bright pastels that mesh with dark UI palette
const CAMELOT_COLORS: Record<number, string> = {
  1:  "#c084fc",  // Violet
  2:  "#818cf8",  // Indigo
  3:  "#38bdf8",  // Sky Blue
  4:  "#34d399",  // Emerald
  5:  "#4ade80",  // Green
  6:  "#a3e635",  // Lime
  7:  "#facc15",  // Yellow
  8:  "#fb923c",  // Orange
  9:  "#f472b6",  // Pink
  10: "#e879f9",  // Fuchsia
  11: "#a78bfa",  // Purple
  12: "#60a5fa",  // Blue
};

// Reverse map: Camelot → preferred musical key
const CAMELOT_TO_KEY: Record<string, string> = {};
for (const [musical, camelot] of Object.entries(KEY_TO_CAMELOT)) {
  // First entry wins (avoids enharmonic duplicates like G#m/Abm)
  if (!CAMELOT_TO_KEY[camelot]) CAMELOT_TO_KEY[camelot] = musical;
}

export function toCamelot(key: string): string {
  if (!key) return "";
  return KEY_TO_CAMELOT[key] || key;
}

/** Convert any key format to musical notation. */
export function toMusical(key: string): string {
  if (!key) return "";
  const k = key.trim();
  // Already musical notation
  if (KEY_TO_CAMELOT[k]) return k;
  // Camelot → musical
  const upper = k.toUpperCase();
  if (CAMELOT_TO_KEY[upper]) return CAMELOT_TO_KEY[upper];
  // Open Key → musical (via Camelot intermediate)
  const okMatch = k.match(/^(\d{1,2})[md]$/i);
  if (okMatch) {
    const num = parseInt(okMatch[1]);
    const isMinor = k.toLowerCase().endsWith("m");
    const camelot = `${num}${isMinor ? "A" : "B"}`;
    if (CAMELOT_TO_KEY[camelot]) return CAMELOT_TO_KEY[camelot];
  }
  return k;
}

// Open Key → Camelot number mapping
const OPENKEY_TO_NUM: Record<string, number> = {
  "1m": 1, "2m": 2, "3m": 3, "4m": 4, "5m": 5, "6m": 6,
  "7m": 7, "8m": 8, "9m": 9, "10m": 10, "11m": 11, "12m": 12,
  "1d": 1, "2d": 2, "3d": 3, "4d": 4, "5d": 5, "6d": 6,
  "7d": 7, "8d": 8, "9d": 9, "10d": 10, "11d": 11, "12d": 12,
};

// Get color from any key format — always resolves to Camelot number
export function camelotColor(key: string): string {
  if (!key || key === "—") return "#ff9f0a";

  const k = key.trim();

  // Camelot format (e.g. "8A", "3B", "12a")
  const camelotMatch = k.match(/^(\d{1,2})[AB]$/i);
  if (camelotMatch) {
    return CAMELOT_COLORS[parseInt(camelotMatch[1])] || "#ff9f0a";
  }

  // Open Key format (e.g. "1m", "5d", "12m")
  const openKeyMatch = k.match(/^(\d{1,2})[md]$/i);
  if (openKeyMatch) {
    const num = OPENKEY_TO_NUM[k.toLowerCase()];
    if (num) return CAMELOT_COLORS[num];
  }

  // Musical notation — exact match (e.g. "Am", "C#m", "Bb")
  const camelot = KEY_TO_CAMELOT[k];
  if (camelot) {
    const m = camelot.match(/^(\d+)/);
    if (m) return CAMELOT_COLORS[parseInt(m[1])] || "#ff9f0a";
  }

  // Long-form keys: "A minor" → "Am", "C# major" → "C#"
  const longMatch = k.match(/^([A-G][#b]?)\s*(minor|major|min|maj)$/i);
  if (longMatch) {
    const root = longMatch[1];
    const isMinor = /^min/i.test(longMatch[2]);
    const normalized = isMinor ? `${root}m` : root;
    const cam = KEY_TO_CAMELOT[normalized];
    if (cam) {
      const m = cam.match(/^(\d+)/);
      if (m) return CAMELOT_COLORS[parseInt(m[1])] || "#ff9f0a";
    }
  }

  return "#ff9f0a";
}

/** Parse any key string to Camelot number + mode (A/B). Returns null if unparseable. */
function parseCamelot(key: string): { num: number; mode: "A" | "B" } | null {
  if (!key) return null;
  const k = key.trim();

  // Direct Camelot format
  const cam = k.match(/^(\d{1,2})([AB])$/i);
  if (cam) return { num: parseInt(cam[1]), mode: cam[2].toUpperCase() as "A" | "B" };

  // Open Key → Camelot
  const ok = k.match(/^(\d{1,2})([md])$/i);
  if (ok) return { num: parseInt(ok[1]), mode: ok[2].toLowerCase() === "m" ? "A" : "B" };

  // Musical → Camelot
  const camelot = KEY_TO_CAMELOT[k];
  if (camelot) {
    const m = camelot.match(/^(\d{1,2})([AB])$/i);
    if (m) return { num: parseInt(m[1]), mode: m[2].toUpperCase() as "A" | "B" };
  }

  return null;
}

/** Get set of Camelot keys compatible for harmonic mixing.
 * Returns keys as "8A", "9A", "7A", "8B" format strings. */
export function getCompatibleKeys(key: string): Set<string> {
  const parsed = parseCamelot(key);
  if (!parsed) return new Set();

  const { num, mode } = parsed;
  const results = new Set<string>();

  // Same key
  results.add(`${num}${mode}`);

  // +1 on wheel
  const next = num === 12 ? 1 : num + 1;
  results.add(`${next}${mode}`);

  // -1 on wheel
  const prev = num === 1 ? 12 : num - 1;
  results.add(`${prev}${mode}`);

  // Relative major/minor (same number, other mode)
  results.add(`${num}${mode === "A" ? "B" : "A"}`);

  return results;
}

/** Check if two keys are harmonically compatible. */
export function isKeyCompatible(keyA: string, keyB: string): boolean {
  if (!keyA || !keyB) return false;
  const compatible = getCompatibleKeys(keyA);
  const parsedB = parseCamelot(keyB);
  if (!parsedB) return false;
  return compatible.has(`${parsedB.num}${parsedB.mode}`);
}

