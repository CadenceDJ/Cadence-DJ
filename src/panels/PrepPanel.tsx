import { ActiveView } from "../AppShell";

interface Props { activeView: ActiveView; }

const COMING = ["Gig playlists", "Key compatibility", "Energy arcs", "AI suggestions"];

// Placeholder beat grid strip shown above each track-list area
function BeatGridStrip() {
  return (
    <div className="beat-grid-strip" aria-hidden>
      <div className="beat-grid-meta">
        <span className="beat-grid-label">Beat Grid</span>
        <span className="beat-grid-sub">No track selected</span>
      </div>
      <div className="beat-grid-viz">
        {/* ruler ticks */}
        {Array.from({ length: 32 }).map((_, i) => (
          <div key={i} className={`beat-grid-tick ${i % 4 === 0 ? "beat-grid-beat" : ""} ${i % 16 === 0 ? "beat-grid-bar" : ""}`}/>
        ))}
        {/* empty waveform placeholder */}
        <div className="beat-grid-empty-wave"/>
      </div>
    </div>
  );
}

export default function PrepPanel({ activeView: _ }: Props) {
  return (
    <div className="pp-root">
      <BeatGridStrip />
      <div className="pp-empty">
        <div className="pp-empty-icon">
        <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
          <circle cx="14" cy="14" r="10" stroke="currentColor" strokeWidth="1.8"/>
          <path d="M10 14 L13 17 L18 11"
            stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </div>
      <div className="pp-empty-title"><span style={{ marginRight: 8 }}>◉</span>Prep</div>
      <div className="pp-empty-desc">
        Build sets with confidence — key-compatible suggestions, energy arcs,
        and gig playlists. Coming next session.
      </div>
      <div className="pp-soon">
        {COMING.map(tag => (
          <span key={tag} className="pp-soon-tag">{tag}</span>
        ))}
        </div>
      </div>
    </div>
  );
}
