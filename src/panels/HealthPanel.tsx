import { ActiveView, HealthCounts, ScanState } from "../AppShell";

interface Props {
  activeView: ActiveView;
  onNavigate: (v: ActiveView) => void;
  counts:     HealthCounts;
  scan:       ScanState;
}

// ── Scan ring SVG ─────────────────────────────────────────────
function ScanRing({ progress }: { progress: number }) {
  const r    = 52;
  const circ = 2 * Math.PI * r;
  const dash = (progress / 100) * circ;
  return (
    <svg width="130" height="130" viewBox="0 0 130 130" fill="none">
      <circle cx="65" cy="65" r={r} stroke="var(--border)" strokeWidth="5" fill="none"/>
      <circle cx="65" cy="65" r={r}
        stroke="var(--blue)" strokeWidth="5" fill="none"
        strokeDasharray={`${dash} ${circ - dash}`}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dasharray 0.4s cubic-bezier(0.22,1,0.36,1)" }}
      />
      <text x="65" y="60" textAnchor="middle" fill="var(--text-1)"
        style={{ fontSize: 22, fontWeight: 800, fontFamily: "-apple-system,sans-serif" }}>
        {Math.round(progress)}%
      </text>
      <text x="65" y="78" textAnchor="middle" fill="var(--text-3)"
        style={{ fontSize: 11, fontFamily: "-apple-system,sans-serif" }}>
        complete
      </text>
    </svg>
  );
}

// ── Issue card config ─────────────────────────────────────────
const CARDS = [
  {
    view:    "health-duplicates"     as ActiveView,
    label:   "Duplicates",
    key:     "duplicates"            as keyof HealthCounts,
    variant: "hp-card-amber",
    desc:    "Exact and fuzzy duplicate candidates",
    action:  "Review & remove",
  },
  {
    view:    "health-quality"        as ActiveView,
    label:   "Low Quality",
    key:     "quality"               as keyof HealthCounts,
    variant: "hp-card-red",
    desc:    "Below 320kbps, clipping detected, or missing bitrate",
    action:  "View report",
  },
  {
    view:    "health-missing-tags"   as ActiveView,
    label:   "Missing Tags",
    key:     "missingTags"           as keyof HealthCounts,
    variant: "hp-card-blue",
    desc:    "Tracks missing genre, BPM, key, or other metadata",
    action:  "Fill in tags",
  },
  {
    view:    "health-missing-files"  as ActiveView,
    label:   "Missing Files",
    key:     "missingFiles"          as keyof HealthCounts,
    variant: "hp-card-amber",
    desc:    "Library entries pointing to files that don't exist",
    action:  "Locate or remove",
  },
  {
    view:    "health-orphans"        as ActiveView,
    label:   "Orphaned Tracks",
    key:     "orphans"               as keyof HealthCounts,
    variant: "hp-card-muted",
    desc:    "In library but not in any playlist",
    action:  "Review",
  },
];

// ── Component ─────────────────────────────────────────────────
export default function HealthPanel({ activeView, onNavigate, counts, scan }: Props) {
  const isDone = scan.status === "done";
  const total  = Object.values(counts).reduce((a, b) => a + b, 0);

  // Drill-down placeholder for sub-views
  if (activeView !== "health-overview") {
    const card = CARDS.find(c => c.view === activeView);
    return (
      <div className="hp-drilldown">
        <div className="empty-state">
          <div className="empty-title">{card?.label}</div>
          <div className="empty-desc">Full list with fix actions — coming next session.</div>
          <button className="empty-action" onClick={() => onNavigate("health-overview")}>
            ← Back to overview
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>

      {/* ── Scanning ── */}
      {scan.status === "running" && (
        <div className="hp-scan">
          <ScanRing progress={scan.progress} />
          <div className="hp-scan-label">
            <div className="hp-scan-title">Scanning your library</div>
            <div className="hp-scan-phase">{scan.phase}</div>
          </div>
          <div className="hp-scan-hint">
            Feel free to explore — the scan continues in the background.
          </div>
        </div>
      )}

      {/* ── Results cockpit ── */}
      {isDone && (
        <div className="hp-results">
          <div className="hp-results-head">
            <div className="hp-results-eyebrow">Library Health</div>
            <div className="hp-results-count">{total.toLocaleString()} issues found</div>
            <div className="hp-results-meta">
              across {Object.values(counts).filter(v => v > 0).length} categories
            </div>
          </div>

          <div className="hp-grid">
            {CARDS.map(card => {
              const count = counts[card.key];

              if (count === 0) {
                return (
                  <div key={`clear-${card.key}`} className="hp-card-clear">
                    <div className="hp-card-clear-badge">
                      <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                        <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.3"/>
                        <path d="M4.5 7 L6 8.5 L9.5 5.5" stroke="currentColor" strokeWidth="1.3"
                          strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--green)" }}>Clear</span>
                    </div>
                    <div className="hp-card-clear-label">{card.label}</div>
                  </div>
                );
              }

              return (
                <div
                  key={card.view}
                  className={`hp-card ${card.variant}`}
                  onClick={() => onNavigate(card.view)}
                >
                  <div className="hp-card-count">{count.toLocaleString()}</div>
                  <div className="hp-card-label">{card.label}</div>
                  <div className="hp-card-desc">{card.desc}</div>
                  <div className="hp-card-action">{card.action} →</div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
