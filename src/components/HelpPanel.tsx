import { useState, useEffect, useRef } from "react";

interface HelpPanelProps {
  open:    boolean;
  onClose: () => void;
}

interface HelpSection {
  id:       string;
  emoji:    string;
  title:    string;
  items:    HelpItem[];
}
interface HelpItem {
  q:    string;
  a:    string;
  tags: string[];
}

const HELP_CONTENT: HelpSection[] = [
  {
    id: "getting-started", emoji: "🚀", title: "Getting Started",
    items: [
      { q: "What is Cadence?",
        a: "Cadence is a professional DJ library manager for macOS. It imports your existing rekordbox or Serato library, analyses it for issues, helps you prep gig sets, and publishes a clean library back to your DJ software.",
        tags: ["what","intro","overview","cadence"] },
      { q: "How do I import my library?",
        a: "Open Preferences → Library → Import. Cadence auto-detects rekordbox XML and Serato databases. If not found automatically, click 'Browse' to point to the file manually. Your original files are never modified.",
        tags: ["import","library","rekordbox","serato","how"] },
      { q: "Does Cadence modify my original library?",
        a: "No. Cadence works on its own internal database. Your rekordbox XML and Serato database are read-only. Changes only export when you explicitly click Publish.",
        tags: ["safe","modify","original","non-destructive","read-only"] },
    ],
  },
  {
    id: "library", emoji: "🎵", title: "Library",
    items: [
      { q: "What does 'All Tracks' show?",
        a: "Every track from your imported library. You can search by title, artist, BPM, key (Camelot or Open Key), or file format. Click any column header to sort.",
        tags: ["all tracks","library","search","sort","browse"] },
      { q: "How do keys work in Cadence?",
        a: "Cadence supports three key formats: Camelot Wheel (8A, 3B), Open Key (1m, 4d), and standard musical notation (Cm, F#). Change your preferred format in Preferences → Display. Key colours follow the Camelot wheel — matching numbers mix harmonically.",
        tags: ["key","camelot","open key","musical","bpm","harmonic"] },
      { q: "What do the quality badges (FLAC, 320, WAV) mean?",
        a: "They show the audio format and bitrate. FLAC and WAV are lossless. 320 means 320kbps MP3. 192 and 128 mean lower-quality MP3 — the Health panel will flag these under Low Quality.",
        tags: ["quality","flac","wav","320","192","bitrate","format"] },
      { q: "What does the coloured dot next to a track mean?",
        a: "Green = file found and healthy. Amber = issue detected (missing tag, low quality, or path problem). Click a track to open the inspector for details.",
        tags: ["dot","status","green","amber","indicator","health"] },
    ],
  },
  {
    id: "health", emoji: "🩺", title: "Health",
    items: [
      { q: "How does the library scan work?",
        a: "Click 'Scan Library' from the command palette (⌘K) or the Health overview. Cadence reads every track's metadata, checks file paths, compares bitrates, and cross-references for duplicates. It runs in the background.",
        tags: ["scan","how","background","detect","check"] },
      { q: "What counts as a duplicate?",
        a: "Tracks with matching title + artist, or identical audio fingerprints (if fingerprinting is enabled in Preferences). Near-duplicates — same song, different versions — are grouped but not auto-deleted.",
        tags: ["duplicate","copy","same","fingerprint","identical"] },
      { q: "What is Low Quality?",
        a: "Any track below 256kbps or with a corrupted/clipped waveform. The threshold is configurable in Preferences → Health → Quality Threshold.",
        tags: ["low quality","bitrate","256","corrupt","threshold"] },
      { q: "What are Missing Tags?",
        a: "Tracks where BPM, key, artist, genre, or year fields are blank. Cadence can auto-fill BPM and key via analysis — right-click any flagged track and choose 'Analyse'.",
        tags: ["missing tags","metadata","bpm","key","genre","artist","year"] },
      { q: "What are Unplayed in Software tracks?",
        a: "Tracks with zero plays in rekordbox or Serato software. Note: plays on CDJs/XDJs via USB export are not counted — if you mostly play on hardware, these tracks may not actually be unused.",
        tags: ["stale","unplayed","unused","neglected","never played","software","cdj","xdj"] },
      { q: "What are Missing Files?",
        a: "Tracks where the audio file can't be found at its stored path. This happens when you move files in Finder. Use 'Relocate' to point Cadence to the new location.",
        tags: ["missing files","not found","path","broken link","relocate"] },
    ],
  },
  {
    id: "prep", emoji: "🎛️", title: "Prep & Gig Sets",
    items: [
      { q: "What is a Gig Set?",
        a: "A gig set is a smart playlist you build for a specific performance. Unlike static playlists, Cadence tracks key compatibility, energy flow, and BPM range — and flags transitions that might clash.",
        tags: ["gig set","set","playlist","performance","prep","show"] },
      { q: "How do Suggestions work?",
        a: "Seed a gig set with a few tracks. Cadence analyses the keys and BPM range and surfaces tracks from your library that mix harmonically and sit in a compatible energy range. It never adds tracks automatically.",
        tags: ["suggestions","ai","recommend","harmonic","mix","next"] },
    ],
  },
  {
    id: "publish", emoji: "📤", title: "Publishing",
    items: [
      { q: "What does Publish do?",
        a: "Publish exports your curated library back to rekordbox XML or Serato database format. You always see a diff (what changed) before anything is written. The previous version is kept for 30 days.",
        tags: ["publish","export","rekordbox","serato","sync","send"] },
      { q: "Can I undo a Publish?",
        a: "Yes. Cadence keeps the last 30 days of publish history. Go to Preferences → Publish History to restore a previous version.",
        tags: ["undo","revert","rollback","history","restore"] },
    ],
  },
  {
    id: "keyboard", emoji: "⌨️", title: "Keyboard Shortcuts",
    items: [
      { q: "Open Command Palette",        a: "⌘K — search and run any action from anywhere in the app.", tags: ["shortcut","keyboard","command","palette","cmd k"] },
      { q: "Search current view",         a: "⌘F focuses the search bar. Or just start typing when the Library panel is active.", tags: ["search","find","filter","type","cmd f"] },
      { q: "Navigate between sections",   a: "⌘1 = All Tracks, ⌘2 = rekordbox, ⌘3 = Serato. ⌘L = Library, ⌘⇧H = Health, ⌘⇧S = Stores, ⌘⇧B = Backups", tags: ["shortcut","navigate","section","cmd 1","cmd 2","cmd 3"] },
      { q: "Library track shortcuts",     a: "Space = play/pause, Enter = load to deck, i = track info, ←→ = seek, +/- = zoom waveform, Delete = remove selected, ⌘A = select all", tags: ["play","pause","enter","delete","remove","select all","space","seek","zoom"] },
      { q: "Close any panel or modal",    a: "Escape closes the current popover, command palette, or inspector.", tags: ["close","escape","esc","dismiss"] },
    ],
  },
  {
    id: "settings", emoji: "⚙️", title: "Preferences",
    items: [
      { q: "Where are Preferences?",
        a: "Cadence menu → Preferences (⌘,). You can change theme, key display format, track density, quality threshold, and default export format.",
        tags: ["preferences","settings","configure","theme","density","cmd comma"] },
      { q: "Can I change the key display format?",
        a: "Yes. Preferences → Display → Key Format. Choose Camelot, Open Key, or standard musical notation. The change applies everywhere immediately.",
        tags: ["key format","camelot","open key","musical","display","change"] },
      { q: "Can I change the app theme?",
        a: "Yes. Preferences → Display → Theme. Auto follows your system setting. Dark and Light are always available.",
        tags: ["theme","dark","light","auto","system","appearance"] },
    ],
  },
];

export default function HelpPanel({ open, onClose }: HelpPanelProps) {
  const [query,        setQuery]        = useState("");
  const [openSection,  setOpenSection]  = useState<string | null>("getting-started");
  const [openItem,     setOpenItem]     = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) { setTimeout(() => inputRef.current?.focus(), 60); setQuery(""); }
  }, [open]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [open, onClose]);

  const q = query.trim().toLowerCase();

  // Filter: if searching, show all matching items flat; otherwise show sectioned
  const filteredSections = HELP_CONTENT.map(s => ({
    ...s,
    items: q
      ? s.items.filter(it =>
          it.q.toLowerCase().includes(q) ||
          it.a.toLowerCase().includes(q) ||
          it.tags.some(t => t.includes(q))
        )
      : s.items,
  })).filter(s => s.items.length > 0);

  const highlightText = (text: string) => {
    if (!q) return text;
    const idx = text.toLowerCase().indexOf(q);
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <mark className="help-highlight">{text.slice(idx, idx + q.length)}</mark>
        {text.slice(idx + q.length)}
      </>
    );
  };

  if (!open) return null;

  return (
    <div className="help-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="help-panel">

        {/* Header */}
        <div className="help-header">
          <div className="help-header-left">
            <div className="help-title">Help & Guide</div>
            <div className="help-subtitle">Everything you need to know about Cadence</div>
          </div>
          <button className="help-close" onClick={onClose} aria-label="Close help">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M1 1L9 9M9 1L1 9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        {/* Search */}
        <div className="help-search-row">
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
            <circle cx="6" cy="6" r="4.5" stroke="currentColor" strokeWidth="1.4"/>
            <path d="M9.5 9.5L13 13" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
          </svg>
          <input
            ref={inputRef}
            className="help-search-input"
            type="text"
            placeholder="Search help…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            spellCheck={false}
            autoComplete="off"
          />
          {query && (
            <button className="help-search-clear" onClick={() => setQuery("")} aria-label="Clear">
              <svg width="8" height="8" viewBox="0 0 8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                <path d="M1 1l6 6M7 1L1 7"/>
              </svg>
            </button>
          )}
        </div>
        <div className="help-divider"/>

        {/* Content */}
        <div className="help-content">
          {filteredSections.length === 0 ? (
            <div className="help-empty">
              No results for "<strong>{query}</strong>"
              <span>Try a different keyword like "import", "scan", or "key"</span>
            </div>
          ) : (
            filteredSections.map(section => (
              <div key={section.id} className="help-section">
                <div
                  className={`help-section-header ${openSection === section.id && !q ? "open" : ""}`}
                  onClick={() => !q && setOpenSection(p => p === section.id ? null : section.id)}
                >
                  <span className="help-section-emoji">{section.emoji}</span>
                  <span className="help-section-title">{section.title}</span>
                  <span className="help-section-count">{section.items.length}</span>
                  {!q && (
                    <svg className="help-section-chevron" width="10" height="10" viewBox="0 0 10 10" fill="none">
                      <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    </svg>
                  )}
                </div>
                <div className={`help-section-body ${(openSection === section.id || !!q) ? "open" : ""}`}>
                  {section.items.map((item, i) => {
                    const itemKey = `${section.id}-${i}`;
                    const isOpen  = openItem === itemKey;
                    return (
                      <div key={i} className={`help-item ${isOpen ? "open" : ""}`}>
                        <div className="help-item-q" onClick={() => setOpenItem(p => p === itemKey ? null : itemKey)}>
                          <span>{highlightText(item.q)}</span>
                          <svg className="help-item-chevron" width="9" height="9" viewBox="0 0 9 9" fill="none">
                            <path d="M2 3L4.5 5.5L7 3" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                          </svg>
                        </div>
                        <div className="help-item-a">
                          {highlightText(item.a)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="help-footer">
          <span>Press <kbd>Esc</kbd> to close</span>
          <span>·</span>
          <span>⌘K to open commands</span>
        </div>
      </div>
    </div>
  );
}
