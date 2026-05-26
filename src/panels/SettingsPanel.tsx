import { useState, useRef, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
// Display size uses CSS zoom on documentElement
import { useToast } from "../components/Toast";
import { getCurrentVersion } from "../lib/updateChecker";
import { changelog } from "../changelog";
import "./SettingsPanel.css";

type DisplaySize = "compact" | "default" | "large";
const DISPLAY_SIZES: Record<DisplaySize, { zoom: number; label: string }> = {
  compact:  { zoom: 0.85, label: "Compact" },
  default:  { zoom: 1.0,  label: "Default" },
  large:    { zoom: 1.15, label: "Large" },
};

interface Props {
  theme: "dark" | "light" | "auto";
  onThemeChange: (t: "dark" | "light" | "auto") => void;
  defaultSource: "all" | "rekordbox" | "serato" | "none" | "unset" | undefined;
  onDefaultSourceChange: (s: "all" | "rekordbox" | "serato") => void;
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string; icon?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const groupRef = useRef<HTMLDivElement>(null);
  const btnRefs = useRef<Map<T, HTMLButtonElement>>(new Map());
  const [slider, setSlider] = useState<{ left: number; width: number } | null>(null);
  const [animated, setAnimated] = useState(false);

  useEffect(() => {
    const btn = btnRefs.current.get(value);
    if (!btn) return;
    // Use rAF to ensure DOM has painted the button widths
    requestAnimationFrame(() => {
      setSlider({ left: btn.offsetLeft, width: btn.offsetWidth });
      // Enable transition after the first position is set (no animation on mount)
      requestAnimationFrame(() => setAnimated(true));
    });
  }, [value]);

  return (
    <div className="sp-theme-group" ref={groupRef}>
      {slider && (
        <div
          className={`sp-seg-slider${animated ? " sp-seg-animated" : ""}`}
          style={{ left: slider.left, width: slider.width }}
        />
      )}
      {options.map(opt => (
        <button
          key={opt.value}
          ref={el => { if (el) btnRefs.current.set(opt.value, el); }}
          className={`sp-seg-btn${value === opt.value ? " active" : ""}`}
          onClick={() => onChange(opt.value)}
        >
          {opt.icon && <span className="sp-theme-icon">{opt.icon}</span>}
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function LibraryPathRow({ label, pathKey }: { label: string; pathKey: "rekordbox" | "serato" }) {
  const [path, setPath] = useState("");
  const [defaultPath, setDefaultPath] = useState("");
  const toast = useToast();

  useEffect(() => {
    invoke<Record<string, string>>("get_library_paths")
      .then(paths => {
        setPath(paths[pathKey] || "");
        setDefaultPath(paths[`${pathKey}_default`] || "");
      })
      .catch(e => { if (import.meta.env.DEV) console.warn("[settings] get paths:", e); });
  }, [pathKey]);

  const handleBrowse = async () => {
    try {
      const selected = await invoke<string | null>("pick_directory");
      if (!selected) return;
      const args: Record<string, string | null> = { rekordbox: null, serato: null };
      // Get current other path
      const paths = await invoke<Record<string, string>>("get_library_paths");
      args.rekordbox = paths.rekordbox || null;
      args.serato = paths.serato || null;
      args[pathKey] = selected;
      await invoke("set_library_paths", args);
      setPath(selected);
      toast.success(`${label} path updated`);
    } catch (e) { if (import.meta.env.DEV) console.error("[settings] set library path failed:", e); toast.error("Could not update library path"); }
  };

  const handleReset = async () => {
    try {
      const args: Record<string, string | null> = { rekordbox: null, serato: null };
      const paths = await invoke<Record<string, string>>("get_library_paths");
      args.rekordbox = paths.rekordbox || null;
      args.serato = paths.serato || null;
      args[pathKey] = defaultPath;
      await invoke("set_library_paths", args);
      setPath(defaultPath);
      toast.success(`${label} path reset to default`);
    } catch (e) {
      if (import.meta.env.DEV) console.error("[settings] reset library path failed:", e);
      toast.error(
        "Could not reset library path",
        e instanceof Error ? e.message : String(e),
      );
    }
  };

  const isCustom = path && defaultPath && path !== defaultPath;

  return (
    <div className="sp-row sp-row-path">
      <div className="sp-row-text">
        <div className="sp-row-label">{label}</div>
        <div className="sp-row-desc sp-path-value" title={path}>{path || "Not configured"}</div>
      </div>
      <div className="sp-path-actions">
        {isCustom && (
          <button className="sp-secondary-btn" onClick={handleReset}>Reset</button>
        )}
        <button className="sp-secondary-btn" onClick={handleBrowse}>Browse</button>
      </div>
    </div>
  );
}

function SearchRootsEditor() {
  const [roots, setRoots] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const parsed = raw ? JSON.parse(raw) : {};
      return Array.isArray(parsed.scanSearchRoots) ? parsed.scanSearchRoots : [];
    } catch { return []; }
  });

  const saveRoots = (newRoots: string[]) => {
    setRoots(newRoots);
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.scanSearchRoots = newRoots;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {}
  };

  const handleAdd = async () => {
    try {
      const selected = await invoke<string | null>("pick_directory");
      if (selected && !roots.includes(selected)) {
        saveRoots([...roots, selected]);
      }
    } catch (e) {
      if (import.meta.env.DEV) console.error("[settings] pick directory failed:", e);
    }
  };

  const handleRemove = (idx: number) => {
    saveRoots(roots.filter((_, i) => i !== idx));
  };

  return (
    <div className="sp-search-roots">
      {roots.map((r, i) => (
        <div key={r} className="sp-search-root-item">
          <span className="sp-search-root-path" title={r}>{r.split("/").slice(-3).join("/")}</span>
          <button className="sp-search-root-remove" onClick={() => handleRemove(i)} title="Remove">×</button>
        </div>
      ))}
      <button className="sp-secondary-btn" onClick={handleAdd}>+ Add Location</button>
    </div>
  );
}

export default function SettingsPanel({ theme, onThemeChange, defaultSource, onDefaultSourceChange }: Props) {
  const toast = useToast();
  const [clearing, setClearing] = useState(false);
  // Parse prefs once for both initial values
  const [qualityThreshold, setQualityThreshold] = useState<number>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      return raw ? (JSON.parse(raw).qualityThreshold ?? 320) : 320;
    } catch { return 320; }
  });
  const [displaySize, setDisplaySize] = useState<DisplaySize>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      return raw ? (JSON.parse(raw).displaySize ?? "default") : "default";
    } catch { return "default" as DisplaySize; }
  });
  const [autoCheckUpdates, setAutoCheckUpdates] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem("cadence_prefs");
      return raw ? (JSON.parse(raw).autoCheckUpdates ?? true) : true;
    } catch { return true; }
  });

  const handleDisplaySize = (s: DisplaySize) => {
    setDisplaySize(s);
    const target = DISPLAY_SIZES[s].zoom;
    const current = parseFloat(document.documentElement.style.zoom || "1");
    // Animate zoom smoothly over 250ms using rAF
    const duration = 250;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min((now - start) / duration, 1);
      // ease-out cubic
      const ease = 1 - Math.pow(1 - t, 3);
      document.documentElement.style.zoom = String(current + (target - current) * ease);
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.displaySize = s;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {} // best-effort
  };

  const handleQualityThreshold = async (t: string) => {
    const val = parseInt(t, 10);
    if (isNaN(val)) return;
    const clamped = Math.max(128, Math.min(1024, val));
    setQualityThreshold(clamped);
    try {
      await invoke("set_quality_threshold", { threshold: clamped });
    } catch (e) {
      // Backend rejected the threshold — UI value will desync from
      // what the next Health scan actually uses. Tell the user so
      // they can retry, instead of silently keeping a stale value.
      toast.error(
        "Could not save quality threshold",
        e instanceof Error ? e.message : String(e),
      );
    }
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.qualityThreshold = clamped;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {} // best-effort localStorage write
  };

  const handleAutoCheckUpdates = (enabled: boolean) => {
    setAutoCheckUpdates(enabled);
    try {
      const raw = localStorage.getItem("cadence_prefs");
      const stored = raw ? JSON.parse(raw) : {};
      stored.autoCheckUpdates = enabled;
      localStorage.setItem("cadence_prefs", JSON.stringify(stored));
    } catch {} // best-effort
  };

  // Set threshold + display zoom on mount
  useEffect(() => {
    invoke("set_quality_threshold", { threshold: qualityThreshold }).catch(() => {}); // best-effort
    const { zoom } = DISPLAY_SIZES[displaySize];
    document.documentElement.style.zoom = String(zoom);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleClearCache = async () => {
    setClearing(true);
    try {
      await invoke("clear_cache");
      toast.success("Cache cleared", "Temporary data and scan cache removed");
    } catch {
      // clear_cache may not exist yet — clear localStorage as fallback
      try {
        const prefs = localStorage.getItem("cadence_prefs");
        localStorage.clear();
        if (prefs) localStorage.setItem("cadence_prefs", prefs); // keep prefs
        toast.success("Local cache cleared");
      } catch {
        toast.error("Failed to clear cache");
      }
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="sp-root">
      <div className="sp-header">
        {/* Title owned by top toolbar */}
        <p className="sp-subtitle">Customize how Cadence looks and behaves</p>
      </div>

      <div className="sp-sections">
        {/* Appearance */}
        <div className="sp-section">
          <h3 className="sp-section-title">Appearance</h3>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Theme</div>
              <div className="sp-row-desc">Choose a color scheme for the interface</div>
            </div>
            <SegmentedControl
              options={[
                { value: "dark" as const, label: "Dark" },
                { value: "light" as const, label: "Light" },
                { value: "auto" as const, label: "Auto" },
              ]}
              value={theme}
              onChange={onThemeChange}
            />
          </div>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Display Size</div>
              <div className="sp-row-desc">Resize the window to a preset size</div>
            </div>
            <SegmentedControl
              options={[
                { value: "compact" as const, label: "Compact" },
                { value: "default" as const, label: "Default" },
                { value: "large" as const, label: "Large" },
              ]}
              value={displaySize}
              onChange={handleDisplaySize}
            />
          </div>
        </div>

        {/* Library */}
        <div className="sp-section">
          <h3 className="sp-section-title">Library</h3>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Default Source</div>
              <div className="sp-row-desc">Which library to show on launch</div>
            </div>
            <SegmentedControl
              options={[
                { value: "all" as const, label: "All" },
                { value: "rekordbox" as const, label: "rekordbox" },
                { value: "serato" as const, label: "Serato" },
              ]}
              value={(defaultSource === "all" || defaultSource === "rekordbox" || defaultSource === "serato") ? defaultSource : "rekordbox"}
              onChange={onDefaultSourceChange}
            />
          </div>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Quality Threshold</div>
              <div className="sp-row-desc">Tracks below this bitrate (kbps) are flagged as low quality. Lossless formats are always excluded.</div>
            </div>
            <SegmentedControl
              options={[
                { value: "128", label: "128" },
                { value: "192", label: "192" },
                { value: "256", label: "256" },
                { value: "320", label: "320" },
              ]}
              value={String(qualityThreshold) as "128" | "192" | "256" | "320"}
              onChange={(v) => handleQualityThreshold(v)}
            />
          </div>
        </div>

        {/* Library Paths */}
        <div className="sp-section">
          <h3 className="sp-section-title">Library Paths</h3>
          <LibraryPathRow label="Rekordbox" pathKey="rekordbox" />
          <LibraryPathRow label="Serato" pathKey="serato" />
        </div>

        {/* Scan Search Roots */}
        <div className="sp-section">
          <h3 className="sp-section-title">Missing File Search</h3>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Additional Search Locations</div>
              <div className="sp-row-desc">Cadence scans ~/Music, ~/Downloads, and mounted volumes by default. Add extra folders here.</div>
            </div>
          </div>
          <SearchRootsEditor />
        </div>

        {/* Updates */}
        <div className="sp-section">
          <h3 className="sp-section-title">Updates</h3>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Check for Updates Automatically</div>
              <div className="sp-row-desc">Cadence will periodically check for new versions</div>
            </div>
            <button
              className={`sp-toggle${autoCheckUpdates ? " sp-toggle--on" : ""}`}
              onClick={() => handleAutoCheckUpdates(!autoCheckUpdates)}
              aria-label="Toggle automatic update checks"
              aria-pressed={autoCheckUpdates}
            >
              <span className="sp-toggle-knob" />
            </button>
          </div>
        </div>

        {/* Data */}
        <div className="sp-section">
          <h3 className="sp-section-title">Data</h3>
          <div className="sp-row">
            <div className="sp-row-text">
              <div className="sp-row-label">Clear Cache</div>
              <div className="sp-row-desc">Remove cached analysis data and rescan from scratch</div>
            </div>
            <button
              className="sp-danger-btn"
              onClick={handleClearCache}
              disabled={clearing}
            >
              {clearing ? "Clearing..." : "Clear Cache"}
            </button>
          </div>
        </div>

        {/* Legal */}
        <div className="sp-section">
          <h3 className="sp-section-title">Legal</h3>
          <div className="sp-row sp-row-links">
            <a href="https://cadencedj.com/terms" target="_blank" rel="noopener noreferrer" className="sp-link">Terms of Service</a>
            <span className="sp-link-sep">·</span>
            <a href="https://cadencedj.com/privacy" target="_blank" rel="noopener noreferrer" className="sp-link">Privacy Policy</a>
          </div>
        </div>

        {/* About */}
        <div className="sp-section">
          <h3 className="sp-section-title">About</h3>
          <div className="sp-about">
            <span className="sp-about-name">Cadence</span>
            <span className="sp-about-version">v{getCurrentVersion()} (Beta)</span>
          </div>
          <div className="sp-about-shortcuts">
            <span className="sp-shortcut-hint">⌘⇧F — Quick Bug Report</span>
          </div>
        </div>

        {/* What's New */}
        <div className="sp-section">
          <h3 className="sp-section-title">What&apos;s New</h3>
          <div className="sp-changelog">
            {changelog.slice(0, 3).map((entry) => (
              <div key={entry.version} className="sp-changelog-entry">
                <div className="sp-changelog-header">
                  <span className="sp-changelog-version">v{entry.version}</span>
                  <span className="sp-changelog-date">{entry.date}</span>
                </div>
                <ul className="sp-changelog-list">
                  {entry.highlights.map((h, i) => (
                    <li key={i} className="sp-changelog-item">{h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
