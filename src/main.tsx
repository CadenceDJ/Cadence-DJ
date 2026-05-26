import React from "react";
import ReactDOM from "react-dom/client";
import "./foundation.css";
import App from "./App";
import TrayApp from "./TrayApp";

// Apply display-size zoom BEFORE React mounts so users on compact
// (0.85) or large (1.15) don't see a flash of 1.0 layout that snaps
// after the first React commit. App.tsx still re-applies on mount
// for runtime preference changes; keep these in sync if the zoom
// map ever changes. Lives here (not as an inline <script> in
// index.html) so CSP can stay at `script-src 'self'`.
(function applyDisplayZoomPrePaint() {
  try {
    const raw = localStorage.getItem("cadence_prefs");
    if (!raw) return;
    const prefs = JSON.parse(raw);
    const map: Record<string, number> = { compact: 0.85, default: 1.0, large: 1.15 };
    const zoom = map[prefs && prefs.displaySize] || 1.0;
    if (zoom !== 1.0) {
      // CSS `zoom` is a non-standard property; the type system doesn't
      // declare it. Cast through `unknown` rather than `any` to keep
      // the rest of the codebase strict.
      (document.documentElement.style as unknown as Record<string, string>).zoom = String(zoom);
    }
  } catch { /* best-effort — defaults to 1.0 */ }
})();

// Suppress native browser context menu globally — custom context menus use React state
document.addEventListener("contextmenu", (e) => {
  e.preventDefault();
});

const mode = new URLSearchParams(window.location.search).get("mode");

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    {mode === "tray" ? <TrayApp /> : <App />}
  </React.StrictMode>
);
