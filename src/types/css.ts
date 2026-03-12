// ═══════════════════════════════════════════════════════════════
//  CSS UTILITIES — shared type helpers for inline styles
// ═══════════════════════════════════════════════════════════════

import type React from "react";

/**
 * Extends React.CSSProperties to allow CSS custom properties (--vars).
 * Use this instead of `as any` when passing CSS variables via style prop.
 */
export interface CSSCustomProperties extends React.CSSProperties {
  [key: `--${string}`]: string | number;
}
