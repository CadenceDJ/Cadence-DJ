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

// Open Key mapping from musical key
const KEY_TO_OPENKEY: Record<string, string> = {
  "Abm": "1m", "G#m": "1m", "Ebm": "2m", "D#m": "2m",
  "Bbm": "3m", "A#m": "3m", "Fm":  "4m", "Cm":  "5m",
  "Gm":  "6m", "Dm":  "7m", "Am":  "8m", "Em":  "9m",
  "Bm":  "10m","F#m": "11m","C#m": "12m",
  "Ab":  "1d", "G#":  "1d", "Eb":  "2d", "D#":  "2d",
  "Bb":  "3d", "A#":  "3d", "F":   "4d", "C":   "5d",
  "G":   "6d", "D":   "7d", "A":   "8d", "E":   "9d",
  "B":   "10d","F#":  "11d","C#":  "12d",
};

// Color per Camelot position — NEON vivid for dark UI
const CAMELOT_COLORS: Record<number, string> = {
  1:  "#FF2D2D",  // Neon Red
  2:  "#FF6600",  // Neon Orange
  3:  "#FF9900",  // Neon Amber
  4:  "#FFDD00",  // Neon Yellow
  5:  "#66FF00",  // Neon Lime
  6:  "#00FF66",  // Neon Green
  7:  "#00FFCC",  // Neon Teal
  8:  "#00AAFF",  // Neon Blue
  9:  "#4455FF",  // Neon Indigo
  10: "#9933FF",  // Neon Purple
  11: "#FF00CC",  // Neon Magenta
  12: "#FF0055",  // Neon Rose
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

export function toOpenKey(key: string): string {
  if (!key) return "";
  return KEY_TO_OPENKEY[key] || key;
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

// Format a key for display based on user preference
export function formatKey(
  key: string,
  format: "camelot" | "musical" | "openkey" | "both"
): string {
  if (!key) return "—";
  switch (format) {
    case "camelot":  return KEY_TO_CAMELOT[key] || key;
    case "musical":  return key;
    case "openkey":  return KEY_TO_OPENKEY[key] || key;
    case "both": {
      const camelot = KEY_TO_CAMELOT[key] || "";
      return camelot ? `${camelot} · ${key}` : key;
    }
    default: return key;
  }
}
