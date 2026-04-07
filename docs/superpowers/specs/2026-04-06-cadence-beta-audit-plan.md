# Cadence v0.9.4 Beta — Comprehensive Audit + Plan

## Product Identity
Cadence is the trusted operating system for a DJ's library. Not a cleaner or metadata fixer — the safest, smartest, most premium place to repair, understand, and prepare a DJ library across rekordbox and Serato.

## What Each Surface Must Do

### 1. Library (All Tracks / Recently Added / Filtered Views)
**Purpose:** The command center. Where DJs live 80% of the time.
**Must do for beta:**
- Display 20K+ tracks with fast scroll, sort by any column, filter by source
- Search across title/artist/album/genre
- Inline editing of metadata fields
- Load track to deck (double-click or Enter)
- Right-click context menu: edit tags, enrich metadata, add to playlist, show in finder
- Keyboard shortcuts: Space=play/pause, Enter=load, i=info, arrows=navigate, Cmd+K=commander
- Commander palette for quick navigation and actions
- Column visibility customization
- Camelot wheel for key matching
- Deck: waveform visualization, audio playback, hot cues, beat grid, zoom
- Waveform must handle: cached ANLZ data (instant), FFT fallback (background), failure (error + retry)

**Quality bar:** A DJ with 50K tracks should feel this is faster and more capable than rekordbox's browser. Dense but readable at monitor distance. Keyboard-driven for speed.

### 2. Health — Overview (Post-Scan Results)
**Purpose:** Show the big picture — health score, issue counts, recommended repair order.
**Must do for beta:**
- Score ring (0-100) with color-coded verdict
- 6 category cards with real issue counts, each clickable to its drilldown
- Cards in priority repair order: Missing Files → Sync Conflicts → Missing Tags → Duplicates → Low Quality → Stale Tracks
- Each card shows: icon, label, count, description, action link
- Re-scan button
- All 6 cards must show distinct accent colors (hex, not CSS vars)

**Quality bar:** CleanMyMac-style command center. A DJ sees their library health at a glance and knows exactly where to start.

### 3. Health — Library Health (Idle/Scan Page)
**Purpose:** Entry point for health analysis. "Analyze Library" CTA, scan animation.
**Must do for beta:**
- Vinyl turntable animation on idle
- 6 category cards showing what will be checked
- "Analyze Library" CTA button
- Scanning animation: per-module progress bars, overall progress, module labels
- Auto-navigate to Overview when scan completes

**Quality bar:** Premium idle state. The vinyl + glass cards should feel like opening a diagnostic tool, not a loading screen.

### 4. Health — Missing Files Drilldown
**Purpose:** Find tracks whose audio files are missing from disk. Reconnect or remove.
**Must do for beta:**
- Virtualized track list (handles 3,813+ tracks)
- Per-track: title, artist, file path (last 2 segments)
- Batch scan: search drives for moved files, auto-match by filename
- Individual relocate: pick new location via file dialog
- Remove dead references (with confirmation)
- Folder-move detection: group tracks by common folder, relocate as batch
- BetaNote: "Relocate updates the library reference. No files are moved or deleted."
- Loading skeleton, error + retry, empty state with "Next" repair step

**Quality bar:** The DJ must understand that Relocate is safe — it only updates references. The batch scan should feel smart, not manual.

### 5. Health — Duplicates Drilldown
**Purpose:** Detect and resolve duplicate tracks across libraries.
**Must do for beta:**
- Scan for duplicates (metadata-based: title + artist + BPM matching)
- Cluster sidebar: step through duplicate groups one at a time
- Per-cluster: show all copies with source (RB/SR/File), keep/remove toggles
- Batch apply with preview and confirmation modal
- Auto-clean modes (keep highest bitrate, keep rekordbox copy, etc.)
- Restore previous resolution (undo last apply)
- BetaNote: "Review each group carefully. Matched by title, artist, BPM."

**Quality bar:** The cluster review UI is the most complex in the app. It must be self-evident despite its density. The sidebar + main panel split must feel like a real review workflow.

### 6. Health — Low Quality Drilldown
**Purpose:** Flag tracks below bitrate threshold.
**Must do for beta:**
- Virtualized track list with bitrate badges (color-coded: critical, warn, mild)
- Per-track: title, artist, bitrate in kbps
- Replace: pick higher-quality file via file dialog
- Remove: delete reference (with confirmation)
- Enrich: trigger metadata lookup for selected tracks
- BetaNote: "Quality determined by bitrate. Batch upgrade coming."

**Quality bar:** Clear bitrate visualization. The DJ knows exactly which tracks sound bad.

### 7. Health — Missing Tags Drilldown
**Purpose:** Find tracks with incomplete metadata and enrich via providers.
**Must do for beta:**
- Virtualized track list with missing-field pills (title, artist, genre, BPM, key)
- Batch enrichment via BatchEnrichUI:
  - Provider status dots (MB/BP/DC/AID with active/inactive states)
  - "Connect more providers for better results" hint
  - Progress bar during enrichment
  - Review + apply flow with per-track approval
  - Post-enrichment: "X tracks unmatched. Sign in to unlock additional providers."
- Individual enrich via right-click
- Flag for manual attention

**Quality bar:** The flagship health feature. A DJ selects 100 tracks, clicks Enrich, and gets real metadata back from MusicBrainz without signing in. The flow must feel magical, not confusing.

### 8. Health — Stale Tracks Drilldown
**Purpose:** Show tracks with zero software plays (never played in RB/SR).
**Must do for beta:**
- Virtualized track list with date_added column
- CDJ/XDJ disclaimer: "Play counts reflect software plays only. CDJ/XDJ plays not tracked."
- Remove individual tracks (with confirmation)
- Flag for review

**Quality bar:** Honest. No false promises. A DJ understands that "stale" means "not played in software" not "bad music."

### 9. Health — Sync Conflicts Drilldown
**Purpose:** Resolve metadata differences between rekordbox and Serato.
**Must do for beta:**
- Per-field conflict cards: show RB value vs SR value side by side
- Pick buttons: "Use RB" / "Use SR" per field
- Batch resolve: apply all choices at once with confirmation modal
- BetaNote: "Writes to both RB and Serato. Create a backup first."
- Automatic backup before any write (backend enforced)
- 3-layer safety: frontend modal + backend auto-backup + BetaNote

**Quality bar:** The highest-risk surface. A DJ must feel confident that they understand exactly what will change before they click Apply.

### 10. Backups
**Purpose:** Create, browse, and restore library backups.
**Must do for beta:**
- Create manual backup (rekordbox + Serato)
- Browse backup history with timestamps and sizes
- Restore from any backup (with confirmation dialog)
- Confirmation: "Restore will replace your current library. This cannot be undone."
- Cancel button that safely exits
- BetaNote about backup safety

**Quality bar:** Trust-critical. The restore dialog must be clear, honest, and impossible to accidentally trigger.

### 11. Export to USB
**Purpose:** Export tracks to USB drive in rekordbox-compatible format.
**Must do for beta:**
- Playlist selection
- Folder structure options
- Progress bar during export
- BetaNote: "Test with your hardware before a live set."

**Quality bar:** Functional and honest. The DJ knows this creates a structure for CDJs.

### 12. Sync (rekordbox ↔ Serato)
**Purpose:** Sync tracks between DJ software ecosystems.
**Must do for beta:**
- Direction picker (bidirectional / RB→SR / SR→RB)
- Scanning phase: find tracks to sync
- Preview: show what will be added/changed
- Execute with automatic backup
- BetaNote: "Beta feature. Always back up before syncing."

**Quality bar:** The highest-risk operation alongside Sync Conflicts. Must feel safe and predictable.

### 13. Organize / File Consolidation
**Purpose:** Manage playlists and consolidate files into organized folders.
**Must do for beta:**
- Playlist management: create, rename, delete, drag-drop reorder
- Gig/setlist mode
- File consolidation: move files to organized structure + update references
- BetaNote: "Back up before consolidating files."

**Quality bar:** Playlist management should feel native. File consolidation is destructive — must be clearly gated.

### 14. Stores / Beatport
**Purpose:** Search and preview tracks from music stores.
**Must do for beta:**
- Beatport auth flow
- Search by title/artist/genre
- Preview playback
- Genre suggestion chips on empty search
- BetaNote: "Requires a Beatport account."

**Quality bar:** A DJ with a Beatport account can search and preview. Without one, the gate is clear.

### 15. Set Builder (Prep)
**Purpose:** Generate DJ sets based on criteria.
**Must do for beta:**
- Form: seed track, target minutes, energy arc, genre lock, avg track duration
- Generate set via backend
- Display generated track list
- BetaNote: "Early access. Suggestions improve with better metadata."

**Quality bar:** Functional but modest. The DJ gets a working set recommendation.

### 16. Practice Mode
**Purpose:** BPM transition challenges and mix compatibility.
**Must do for beta:**
- Track suggestions for compatible mixing
- BPM matching exercises
- Audio playback of suggested transitions
- BetaNote: "Early preview. Full dual-deck practice coming."

**Quality bar:** Clearly labeled as early. A curious DJ can try it without confusion.

### 17. Insights / Analytics
**Purpose:** Library statistics and visualizations.
**Must do for beta:**
- Track count, BPM histogram, genre distribution, key distribution, quality breakdown
- Real data from compute_dj_analytics
- BetaNote: "More visualizations coming."

**Quality bar:** Numbers are real and useful. Not flashy but informative.

### 18. Community
**Purpose:** DJ profiles and set sharing.
**Must do for beta:**
- Profile editing (name, genres, bio)
- Set sharing concept
- BetaNote: "Preview — growing as more DJs join."

**Quality bar:** Works but honestly empty. A beta tester understands this is early.

### 19. Account / Settings / Feedback
**Purpose:** User account, app preferences, feedback submission.
**Must do for beta:**
- OAuth sign-in (Apple, Google — pending)
- Theme switching (dark/light/auto)
- Quality threshold setting
- Import source preference
- Feedback form with categories

**Quality bar:** Functional settings. Feedback form works.

---

## Current Status vs. Requirements

(To be filled with agent audit findings)

---

## Priority Execution Plan

### Phase 1: Visual Compound Verification (NOW)
Verify that all CSS changes this session produce a good visual result. If not, fix the highest-impact issues immediately.

### Phase 2: Human-Gated Runtime Checks
1. Backup restore dialog click
2. Waveform uncached track
3. MusicBrainz enrichment e2e
4. Overall visual quality sign-off

### Phase 3: Functional Depth Improvements
Based on the gap analysis between "must do" and current state, implement the highest-impact missing functionality.

### Phase 4: Cross-Surface Consistency
Ensure all surfaces use the same glass material, typography hierarchy, spacing system, and interaction patterns.

### Phase 5: Polish & Ship Prep
Final pass on all surfaces, remove any remaining rough edges, prepare beta tester guide.
