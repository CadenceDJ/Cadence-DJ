import { useState } from "react";
import { ActiveView, HealthCounts } from "../AppShell";

// ── Cadence Logo Mark ─────────────────────────────────────────
// 12 camelot-key-colored arc segments forming a "C"
// Colors follow the wheel: 1→12 going clockwise from top
const KEY_COLORS = [
  "#c084fc","#818cf8","#38bdf8","#34d399","#4ade80","#a3e635",
  "#facc15","#fb923c","#f472b6","#e879f9","#a78bfa","#60a5fa",
];

function CadenceLogoMark({ size = 24 }: { size?: number }) {
  const cx = size / 2, cy = size / 2;
  const R = size * 0.44, r = size * 0.25;
  // C spans 270° (from 135° to 45° going counterclockwise = gap on right)
  // We split 270° into 12 equal segments
  const totalDeg = 270;
  const gapDeg   = 90;
  const startDeg = 135; // start at bottom-left, go clockwise
  const segDeg   = totalDeg / 12;
  const gap      = 2; // degrees of gap between segments
  const toRad    = (d: number) => (d * Math.PI) / 180;

  const arc = (startD: number, endD: number, outer: number, inner: number) => {
    const s = toRad(startD), e = toRad(endD);
    const x1 = cx + outer * Math.cos(s), y1 = cy + outer * Math.sin(s);
    const x2 = cx + outer * Math.cos(e), y2 = cy + outer * Math.sin(e);
    const x3 = cx + inner * Math.cos(e), y3 = cy + inner * Math.sin(e);
    const x4 = cx + inner * Math.cos(s), y4 = cy + inner * Math.sin(s);
    const large = endD - startD > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${outer} ${outer} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z`;
  };

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} fill="none" aria-hidden>
      {KEY_COLORS.map((color, i) => {
        const s = startDeg + i * segDeg + gap / 2;
        const e = startDeg + (i + 1) * segDeg - gap / 2;
        return (
          <path
            key={i}
            d={arc(s, e, R, r)}
            fill={color}
            opacity={0.92}
          />
        );
      })}
    </svg>
  );
}

interface SidebarProps {
  activeView:   ActiveView;
  onNavigate:   (v: ActiveView) => void;
  healthCounts: HealthCounts;
  scanDone:     boolean;
}

function ChevronIcon() {
  return (
    <svg width="9" height="9" viewBox="0 0 9 9" fill="none">
      <path d="M3 2 L5.5 4.5 L3 7" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  );
}

const LibraryIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="2" width="11" height="2" rx="1" fill="currentColor"/><rect x="1" y="5.5" width="11" height="2" rx="1" fill="currentColor" opacity=".65"/><rect x="1" y="9" width="7" height="2" rx="1" fill="currentColor" opacity=".35"/></svg>);
const RecentIcon  = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3"/><path d="M6.5 3.5 L6.5 6.5 L8.5 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const PlaylistIcon= () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="2" width="8" height="1.5" rx=".75" fill="currentColor"/><rect x="1" y="5" width="8" height="1.5" rx=".75" fill="currentColor"/><rect x="1" y="8" width="5" height="1.5" rx=".75" fill="currentColor"/><circle cx="10.5" cy="9.5" r="2" stroke="currentColor" strokeWidth="1.2"/></svg>);
const PrepIcon    = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3"/><path d="M4.5 6.5 L6 8 L9 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const SuggestIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5 L7.5 4.5 L10.5 4.5 L8 6.5 L9 9.5 L6.5 7.5 L4 9.5 L5 6.5 L2.5 4.5 L5.5 4.5 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" fill="none"/></svg>);
const DupeIcon    = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="3" width="7" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><rect x="5" y="1" width="7" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.3"/></svg>);
const QualityIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1 8 L3.5 8 L4.5 5 L6 10 L7.5 6.5 L8.5 8.5 L9.5 7 L12 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const TagIcon     = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 1.5 L1.5 7 L7 12.5 L11.5 8 L6 2.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none"/><circle cx="4" cy="4" r="1" fill="currentColor"/></svg>);
const FileIcon    = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M3 1.5 L8.5 1.5 L11.5 4.5 L11.5 11.5 L3 11.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none"/><path d="M8.5 1.5 L8.5 4.5 L11.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M5 7 L9 7 M5 9 L7.5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>);
const OrphanIcon  = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5"/><path d="M6.5 4 L6.5 7 M6.5 9 L6.5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>);

function Section({ id, label, children, defaultOpen = true, badge }: {
  id: string; label: string; children: React.ReactNode; defaultOpen?: boolean; badge?: number;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={`sb-section ${open ? "open" : "closed"}`}>
      <div className="sb-section-header" onClick={() => setOpen(o => !o)} role="button" aria-expanded={open}>
        <div className="sb-section-chevron"><ChevronIcon /></div>
        <span className="sb-section-label">{label}</span>
        {!open && badge != null && badge > 0 && <span className="sb-section-badge">{badge}</span>}
      </div>
      <div className="sb-section-body">{children}</div>
    </div>
  );
}

function Item({ view, label, icon, active, onClick, badge, health, nested }: {
  view: ActiveView; label: string; icon: React.ReactNode; active: boolean; onClick: () => void;
  badge?: number; health?: boolean; nested?: boolean;
}) {
  return (
    <div
      className={`sb-item ${active ? "active" : ""} ${health ? "sb-item-health" : ""} ${nested ? "sb-item-nested" : ""}`}
      onClick={onClick} role="option" aria-selected={active}
    >
      <div className="sb-item-icon">{icon}</div>
      <span className="sb-item-label">{label}</span>
      {badge != null && badge > 0 && <span className="sb-item-badge">{badge > 999 ? "999+" : badge}</span>}
    </div>
  );
}

export default function Sidebar({ activeView, onNavigate, healthCounts, scanDone }: SidebarProps) {
  const totalHealth = healthCounts.duplicates + healthCounts.quality + healthCounts.missingTags + healthCounts.missingFiles + healthCounts.orphans;
  return (
    <nav className="sidebar" role="navigation" aria-label="Main navigation">
      {/* sidebar-header is a native-titlebar-area drag zone — macOS draws its own traffic lights here */}
      <div className="sidebar-header" aria-hidden>
        <div className="sidebar-logo-mark" title="Cadence">
          <span className="sidebar-wordmark">Cadence</span>
        </div>
      </div>
      <div className="sidebar-scroll">
        <Section id="library" label="Library" defaultOpen>
          <Item view="library-all"    label="All Tracks"     icon={<LibraryIcon/>} active={activeView==="library-all"}    onClick={()=>onNavigate("library-all")}/>
          <Item view="library-recent" label="Recently Added" icon={<RecentIcon/>}  active={activeView==="library-recent"} onClick={()=>onNavigate("library-recent")}/>
        </Section>
        <Section id="playlists" label="Playlists" defaultOpen>
          <Item view="library-playlist" label="Tech House 2025" icon={<PlaylistIcon/>} active={activeView==="library-playlist"} onClick={()=>onNavigate("library-playlist")} nested/>
          <Item view="library-playlist" label="Warm Up Sets"    icon={<PlaylistIcon/>} active={false}  onClick={()=>onNavigate("library-playlist")} nested/>
          <Item view="library-playlist" label="Closing Sets"    icon={<PlaylistIcon/>} active={false}  onClick={()=>onNavigate("library-playlist")} nested/>
        </Section>
        <div className="divider" style={{margin:"6px 12px"}}/>
        <Section id="prep" label="Prep" defaultOpen>
          <Item view="prep-sets"         label="Gig Sets"    icon={<PrepIcon/>}    active={activeView==="prep-sets"}         onClick={()=>onNavigate("prep-sets")}/>
          <Item view="prep-suggestions"  label="Suggestions" icon={<SuggestIcon/>} active={activeView==="prep-suggestions"}  onClick={()=>onNavigate("prep-suggestions")}/>
        </Section>
        <div className="divider" style={{margin:"6px 12px"}}/>
        <Section id="health" label="Health" defaultOpen badge={totalHealth}>
          <Item view="health-duplicates"    label="Duplicates"     icon={<DupeIcon/>}    active={activeView==="health-duplicates"}    onClick={()=>onNavigate("health-duplicates")}    badge={scanDone?healthCounts.duplicates:undefined}   health/>
          <Item view="health-quality"       label="Low Quality"    icon={<QualityIcon/>} active={activeView==="health-quality"}       onClick={()=>onNavigate("health-quality")}       badge={scanDone?healthCounts.quality:undefined}      health/>
          <Item view="health-missing-tags"  label="Missing Tags"   icon={<TagIcon/>}     active={activeView==="health-missing-tags"}  onClick={()=>onNavigate("health-missing-tags")}  badge={scanDone?healthCounts.missingTags:undefined}  health/>
          <Item view="health-missing-files" label="Missing Files"  icon={<FileIcon/>}    active={activeView==="health-missing-files"} onClick={()=>onNavigate("health-missing-files")} badge={scanDone?healthCounts.missingFiles:undefined} health/>
          <Item view="health-orphans"       label="Orphaned Tracks"icon={<OrphanIcon/>}  active={activeView==="health-orphans"}       onClick={()=>onNavigate("health-orphans")}       badge={scanDone?healthCounts.orphans:undefined}      health/>
        </Section>
      </div>
    </nav>
  );
}
