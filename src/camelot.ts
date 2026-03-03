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

export function toCamelot(key: string): string {
  if (!key) return "";
  return KEY_TO_CAMELOT[key] || key;
}

export function toOpenKey(key: string): string {
  if (!key) return "";
  return KEY_TO_OPENKEY[key] || key;
}

// Get color from any key format — always resolves to Camelot number
export function camelotColor(key: string): string {
  if (!key) return "#ff9f0a";

  // If already Camelot format (e.g. "8A", "3B")
  const camelotMatch = key.match(/^(\d+)[AB]$/i);
  if (camelotMatch) {
    return CAMELOT_COLORS[parseInt(camelotMatch[1])] || "#ff9f0a";
  }

  // If musical notation — convert to Camelot first
  const camelot = KEY_TO_CAMELOT[key];
  if (camelot) {
    const m = camelot.match(/^(\d+)/);
    if (m) return CAMELOT_COLORS[parseInt(m[1])] || "#ff9f0a";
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
