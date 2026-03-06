"use client";

import type { ReactNode } from "react";

/**
 * Pure-CSS staggered entrance for hero content.
 * Each direct child gets a cascading animation delay via CSS nth-child.
 * No React state, no hydration mismatch, no wrapper divs.
 */
export default function HeroEntrance({ children }: { children: ReactNode }) {
  return <div className="hero-stagger contents">{children}</div>;
}
