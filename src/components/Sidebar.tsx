import { invoke } from "@tauri-apps/api/core";
import { ActiveView, HealthCounts } from "../AppShell";
import type { Playlist } from "../types/playlist";

function CadenceLogoMark({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden>
      <rect x="1"  y="4"  width="3" height="12" rx="1.5" fill="currentColor" opacity="0.90"/>
      <rect x="6"  y="7"  width="3" height="7"  rx="1.5" fill="currentColor" opacity="0.60"/>
      <rect x="11" y="2"  width="3" height="16" rx="1.5" fill="currentColor" opacity="1.00"/>
      <rect x="16" y="5"  width="3" height="10" rx="1.5" fill="currentColor" opacity="0.75"/>
    </svg>
  );
}

interface SidebarProps {
  activeView:   ActiveView;
  onNavigate:   (v: ActiveView) => void;
  healthCounts: HealthCounts;
  scanDone:     boolean;
  playlists?:       Playlist[];
  activePlaylistId?: string | null;
  onPlaylistSelect?: (id: string) => void;
}

const LibraryIcon  = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="2" width="11" height="2" rx="1" fill="currentColor"/><rect x="1" y="5.5" width="11" height="2" rx="1" fill="currentColor" opacity=".65"/><rect x="1" y="9" width="7" height="2" rx="1" fill="currentColor" opacity=".35"/></svg>);
const RecentIcon   = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3"/><path d="M6.5 3.5 L6.5 6.5 L8.5 8" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const PlaylistIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="2" width="8" height="1.5" rx=".75" fill="currentColor"/><rect x="1" y="5" width="8" height="1.5" rx=".75" fill="currentColor"/><rect x="1" y="8" width="5" height="1.5" rx=".75" fill="currentColor"/><circle cx="10.5" cy="9.5" r="2" stroke="currentColor" strokeWidth="1.2"/></svg>);
const PrepIcon     = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3"/><path d="M4.5 6.5 L6 8 L9 5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const SuggestIcon  = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M6.5 1.5 L7.5 4.5 L10.5 4.5 L8 6.5 L9 9.5 L6.5 7.5 L4 9.5 L5 6.5 L2.5 4.5 L5.5 4.5 Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" fill="none"/></svg>);
const DupeIcon     = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="3" width="7" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.3"/><rect x="5" y="1" width="7" height="8" rx="1.5" stroke="currentColor" strokeWidth="1.3"/></svg>);
const QualityIcon  = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1 8 L3.5 8 L4.5 5 L6 10 L7.5 6.5 L8.5 8.5 L9.5 7 L12 7" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const TagIcon      = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 1.5 L1.5 7 L7 12.5 L11.5 8 L6 2.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none"/><circle cx="4" cy="4" r="1" fill="currentColor"/></svg>);
const FileIcon     = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M3 1.5 L8.5 1.5 L11.5 4.5 L11.5 11.5 L3 11.5 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" fill="none"/><path d="M8.5 1.5 L8.5 4.5 L11.5 4.5" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round"/><path d="M5 7 L9 7 M5 9 L7.5 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round"/></svg>);
const OrphanIcon   = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5" stroke="currentColor" strokeWidth="1.3" strokeDasharray="2 1.5"/><path d="M6.5 4 L6.5 7 M6.5 9 L6.5 9.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>);
const HealthOvIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><path d="M1.5 6.5 L4 3.5 L6 7.5 L8 5 L10 6.5 L11.5 5.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const OrganizeIcon = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><rect x="1" y="5" width="8" height="7" rx="1.2" stroke="currentColor" strokeWidth="1.3"/><path d="M4 5 L4 3 Q4 1 6 1 L9 1 Q12 1 12 4 L12 9 Q12 11 10 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none"/><path d="M3.5 8.5 L4.5 9.5 L6.5 7.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/></svg>);
const StoresIcon   = () => (<svg width="13" height="13" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="5" r="3.5" stroke="currentColor" strokeWidth="1.3"/><path d="M1 11 Q1 8 6.5 8 Q12 8 12 11" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" fill="none"/></svg>);

function Section({ label, children }: {
  label: string; children: React.ReactNode; defaultOpen?: boolean; badge?: number;
}) {
  return (
    <div className="sb-section open">
      <div className="sb-section-header">
        <span className="sb-section-label">{label}</span>
      </div>
      <div className="sb-section-body">{children}</div>
    </div>
  );
}

function Item({ label, icon, active, onClick, badge, health, nested }: {
  label: string; icon: React.ReactNode; active: boolean; onClick: () => void;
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

export default function Sidebar({ activeView, onNavigate, healthCounts, scanDone, playlists = [], activePlaylistId, onPlaylistSelect }: SidebarProps) {
  const playlistItems = playlists.filter(p => p.kind === "playlist");
  const totalHealth = healthCounts.duplicates + healthCounts.quality + healthCounts.missingTags +
    healthCounts.missingFiles + healthCounts.orphans + (healthCounts.unknownArtists || 0);
  return (
    <nav className="sidebar" role="navigation" aria-label="Main navigation">
      <div
        className="sidebar-header"
        aria-hidden
        onMouseDown={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest("button,input,select")) return;
          if (e.button !== 0) return;
          e.preventDefault();
          invoke("start_window_drag").catch(() => {});
        }}
        onDoubleClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest("button,input,select")) return;
          invoke("toggle_maximize").catch(() => {});
        }}
      >
        <div className="sidebar-logo-mark" title="Cadence">
          <CadenceLogoMark size={20} />
          <span className="sidebar-wordmark">Cadence</span>
        </div>
      </div>
      <div className="sidebar-scroll">

        <Section label="Library" defaultOpen>
          <Item label="All Tracks"     icon={<LibraryIcon/>} active={activeView==="library-all"}    onClick={()=>onNavigate("library-all")}/>
          <Item label="Recently Added" icon={<RecentIcon/>}  active={activeView==="library-recent"} onClick={()=>onNavigate("library-recent")}/>
        </Section>

        <Section label="Playlists" defaultOpen>
          {playlistItems.length > 0 ? playlistItems.map(pl => (
            <Item
              key={pl.id}
              label={pl.name}
              icon={<PlaylistIcon/>}
              active={activeView === "library-playlist" && activePlaylistId === pl.id}
              onClick={() => onPlaylistSelect?.(pl.id)}
              badge={pl.trackIds.length > 0 ? pl.trackIds.length : undefined}
              nested
            />
          )) : (
            <div className="sb-item sb-item-nested" style={{ opacity: 0.35, cursor: "default", fontSize: 11 }}>
              <div className="sb-item-icon"><PlaylistIcon/></div>
              <span className="sb-item-label">No playlists</span>
            </div>
          )}
        </Section>

        <div className="divider" style={{margin:"6px 12px"}}/>

        <Section label="Prep" defaultOpen>
          <Item label="Gig Sets"    icon={<PrepIcon/>}    active={activeView==="prep-sets"}        onClick={()=>onNavigate("prep-sets")}/>
          <Item label="Suggestions" icon={<SuggestIcon/>} active={activeView==="prep-suggestions"} onClick={()=>onNavigate("prep-suggestions")}/>
        </Section>

        <div className="divider" style={{margin:"6px 12px"}}/>

        <Section label="Organize" defaultOpen>
          <Item label="File Relocator" icon={<OrganizeIcon/>} active={activeView==="organize"} onClick={()=>onNavigate("organize")}/>
          <Item label="Music Stores"   icon={<StoresIcon/>}   active={activeView==="stores"}   onClick={()=>onNavigate("stores")}/>
        </Section>

        <div className="divider" style={{margin:"6px 12px"}}/>

        <Section label="Health" defaultOpen badge={totalHealth}>
          <Item label="Overview"        icon={<HealthOvIcon/>} active={activeView==="health-overview"}        onClick={()=>onNavigate("health-overview")}                                                             health/>
          <Item label="Duplicates"      icon={<DupeIcon/>}    active={activeView==="health-duplicates"}    onClick={()=>onNavigate("health-duplicates")}    badge={scanDone?healthCounts.duplicates:undefined}   health/>
          <Item label="Low Quality"     icon={<QualityIcon/>} active={activeView==="health-quality"}       onClick={()=>onNavigate("health-quality")}       badge={scanDone?healthCounts.quality:undefined}      health/>
          <Item label="Missing Tags"    icon={<TagIcon/>}     active={activeView==="health-missing-tags"}  onClick={()=>onNavigate("health-missing-tags")}  badge={scanDone?healthCounts.missingTags:undefined}  health/>
          <Item label="Missing Files"   icon={<FileIcon/>}    active={activeView==="health-missing-files"} onClick={()=>onNavigate("health-missing-files")} badge={scanDone?healthCounts.missingFiles:undefined} health/>
          <Item label="Orphaned Tracks" icon={<OrphanIcon/>}  active={activeView==="health-orphans"}       onClick={()=>onNavigate("health-orphans")}       badge={scanDone?healthCounts.orphans:undefined}      health/>
        </Section>

      </div>
    </nav>
  );
}
