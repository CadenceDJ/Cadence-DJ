import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { checkForUpdate, getCurrentVersion } from "../lib/updateChecker";
import type { UpdateInfo } from "../lib/updateChecker";
import "./UpdateBanner.css";

const CHECK_INTERVAL = 4 * 60 * 60 * 1000; // 4 hours

export default function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Respect auto-check preference
    try {
      const raw = localStorage.getItem("cadence_prefs");
      if (raw) {
        const prefs = JSON.parse(raw);
        if (prefs.autoCheckUpdates === false) return;
      }
    } catch {} // best-effort localStorage read

    let mounted = true;
    const check = async () => {
      const info = await checkForUpdate();
      if (mounted && info) setUpdate(info);
    };

    // Initial check after short delay (don't block startup)
    const initial = setTimeout(check, 5000);
    const interval = setInterval(check, CHECK_INTERVAL);

    return () => {
      mounted = false;
      clearTimeout(initial);
      clearInterval(interval);
    };
  }, []);

  if (!update || dismissed) return null;

  return (
    <div className="ub-banner">
      <span className="ub-text">
        <span className="ub-label">Update available</span>
        <span className="ub-version">v{getCurrentVersion()} → v{update.version}</span>
        {update.notes && <span className="ub-notes">{update.notes}</span>}
      </span>
      <div className="ub-actions">
        <button
          className="ub-btn ub-btn--download"
          onClick={() => invoke("open_url_fallback", { url: update.url }).catch(() => {})} // best-effort
        >
          Download
        </button>
        <button className="ub-btn ub-btn--dismiss" onClick={() => setDismissed(true)}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
