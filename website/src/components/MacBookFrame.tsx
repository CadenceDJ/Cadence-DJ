import type { ReactNode } from "react";

/* ═══════════════════════════════════════════════════════
   MacBookFrame — CSS-only MacBook Pro mockup
   Wraps any content (usually AppScreenshot) in a
   realistic laptop bezel + base.
   ═══════════════════════════════════════════════════════ */

type MacBookFrameProps = {
  children: ReactNode;
  className?: string;
};

export default function MacBookFrame({
  children,
  className = "",
}: MacBookFrameProps) {
  return (
    <div className={`macbook-frame ${className}`}>
      {/* ── Screen bezel ──────────────────────── */}
      <div className="macbook-screen">
        {/* Camera notch */}
        <div className="macbook-notch">
          <div className="macbook-camera" />
        </div>
        {/* Screen content */}
        <div className="macbook-display">
          {children}
        </div>
      </div>
      {/* ── Base / hinge ──────────────────────── */}
      <div className="macbook-base">
        <div className="macbook-base-indent" />
      </div>
    </div>
  );
}
