# Cadence DJ — Complete App Reference (A-Z)

> Use this document to give any AI (Gemini, ChatGPT, Claude) full context about Cadence for analysis, suggestions, or code generation.

## Identity

- **Product**: Cadence — professional DJ library management desktop app
- **Version**: 0.9.3 (dev build, March 2026)
- **Platform**: macOS (Apple Silicon + Intel, 10.15+)
- **Stack**: Tauri 2 + React 19 + TypeScript 5.9 + Rust + Vite 7
- **Website**: cadencedj.com
- **Target users**: Working DJs who use rekordbox and/or Serato

## What It Does

Cadence is a single desktop app that reads both rekordbox and Serato libraries, provides health auditing (missing files, duplicates, quality issues, metadata gaps, sync conflicts), cross-library sync, AI-powered set building, practice mode with dual-deck playback, community features, and professional waveform visualization. Think "Lexicon + Mixed In Key + library doctor" in one app.

## Architecture

```
┌─────────────────────────────────────────────────┐
│ React 19 Frontend (TypeScript strict, Vite 7)   │
│ 14 panels + 16 components, ~15K lines           │
├─────────────────────────────────────────────────┤
│ Tauri 2 IPC Bridge (106 commands)               │
├─────────────────────────────────────────────────┤
│ Rust Backend (33 modules, ~10K lines)           │
│ - SQLCipher (rekordbox master.db read)          │
│ - Serato library parser                         │
│ - FFT audio analysis (symphonia + rustfft)      │
│ - AcoustID fingerprinting                       │
│ - MusicBrainz/Beatport/Discogs metadata         │
│ - File I/O, tag read/write (lofty)              │
└─────────────────────────────────────────────────┘
```

## Panels (14 screens)

### Library (3,236 lines)
Main view. Track table with 45+ columns organized in 6 groups (Track, DJ, Audio, History, Meta, File). Multi-sort (up to 3 levels), inline cell editing, batch edit, star ratings, color tags, track notes, drag-to-playlist, artwork display. Commander palette (Cmd+K) for fuzzy search across tracks and commands. Deck with waveform visualization, beatgrid, hot cues (1-8), zoom 1x-32x. Camelot wheel for harmonic key filtering. Keyboard shortcut `A` for quick analysis.

### Health (2,845 lines)
6 sub-views:
- **Missing Files**: Tracks with broken file paths. Relocate with Finder picker, scan for file, undo last relocate.
- **Duplicates**: Audio fingerprint-based detection. Auto-clean (conservative/balanced/aggressive). Bucket review system. Rekordbox cleanup XML export. Typed DELETE confirmation for batch operations.
- **Low Quality**: Tracks below configurable bitrate threshold (default 320kbps). Replace with higher quality file while preserving all library references.
- **Missing Tags**: Tracks missing essential metadata (title, artist, genre, BPM, key). Routes to Stores panel for enrichment via MusicBrainz/AcoustID/Beatport.
- **Stale Tracks**: Tracks never played or unused for 2+ years.
- **Sync Conflicts**: Cross-library metadata diffs between rekordbox and Serato. Git-like resolution (pick left/right/merge).

### Organize (699 lines)
File consolidation. Move scattered music files into organized folder structures. 4 templates: artist, artist/album, genre/artist, flat. Conflict resolution (rename/overwrite/skip) with destination path preview. Virtualized preview table. Scroll position preserved on filter change.

### Prep / AI Set Builder (316 lines)
Generate DJ sets with 4 energy arcs (buildup, peak, wave, chill). Target duration 15-180 min. Optional genre lock. Drag-to-reorder with live transition compatibility recalculation. 10-second audio preview per track. Save as playlist, save to gig history, or export directly to USB. Rebuild with one click.

### Practice Mode (404 lines)
Two-track comparison. Load Track A and Track B, see compatibility score (0-100) based on key, BPM, genre, and energy. Audio playback on both decks with crossfader slider. Camelot wheel visualization showing harmonic relationship between both keys. Transition analysis with recommendation (blend/cut/EQ swap).

### Community (498 lines)
Recently redesigned — card-based, discover-first, not form-heavy. Set Cards with genre tags, energy sparklines, track counts. Three-tier privacy: Stealth (default, nothing shared), Anonymized (energy+genres visible, tracks hidden), Public (full tracklist). Compact inline profile editor. Discover tab for browsing public sets and artists.

### Stores (1,226 lines)
Beatport integration (OAuth login, search, metadata enrichment). Analyze tab for track identification via audio fingerprint (AcoustID → MusicBrainz). Provider matching with confidence scoring. Apply enriched metadata to file tags + rekordbox + Serato databases.

### Backups (661 lines)
Local backups + iCloud Drive sync. Cloud backup to Cloudflare R2 with quota management (1GB max, 3 backup limit). Download, restore, delete cloud backups. Backup log with timestamps.

### Sync (489 lines)
Cross-library sync between rekordbox and Serato. Preview changes before applying. 30-second timeout protection. Event-driven progress tracking.

### Export (191 lines)
USB export for CDJ playback. Select playlists, choose folder structure (by artist/genre/flat), export with progress bar. Size estimate before export. Validates target path is mounted. rekordbox-compatible folder structure.

### Insights (219 lines)
Genre distribution (bar chart, top 10), BPM histogram (80-180 range), key distribution (Camelot wheel segments), audio quality breakdown (lossless/high/low), metadata completeness (BPM/key/genre percentages), library sources (rekordbox vs Serato count), decade distribution.

### Settings (463 lines)
Quality threshold (128-1024 kbps), display size zoom, search root directories, auto-update toggle, clear cache (includes waveform cache).

### Account (995 lines)
Profile management, plan display, entitlement status.

### Feedback (290 lines)
Bug reports and feature suggestions with structured submission.

## Waveform Engine

### Rust Analysis (core/waveform.rs)
- 10,000+ data points per track (V3 resolution)
- 2048-sample FFT window for better time resolution
- 5-band frequency analysis: sub-bass (0-60Hz), bass (60-250Hz), low-mid (250-1kHz), high-mid (1-4kHz), high (4kHz+)
- Raw peak amplitude per frame (preserves drum transient spikes)
- Spectral centroid and RMS energy per slice
- Percentile normalization (99th percentile ceiling)
- Cache versioning: V3 entries auto-reject older formats
- FFT-first: always runs full audio analysis, ANLZ only as fallback

### Frontend Renderer (WaveformRenderer.tsx, 358 lines)
- Single mirrored waveform from center line
- Per-bar frequency coloring: continuous RGB blend (bass→green, mid→yellow, high→red)
- Bottom mirror at 85% height, 40% opacity
- Retina-aware: offscreen canvas at `numPts × DPR` resolution
- Smart downsampling: `imageSmoothingEnabled` toggled based on zoom level
- Offscreen canvas pre-render → visible canvas blit for 60fps playback
- Hot cue button row (1-8) below waveform with ANLZ colors

### Overview Strip
- Thin bar showing full track energy
- Aggregates data per display pixel (max amplitude + average color)
- Viewport indicator with dim regions outside visible area
- Click to seek

## Audio Analysis Pipeline

All analysis runs in Rust via `symphonia` decoder:

| Engine | Module | Output |
|--------|--------|--------|
| BPM Detection | `core/bpm.rs` | BPM value + confidence |
| Key Detection | `core/key_detect.rs` | Musical key + Camelot notation + confidence |
| Energy Analysis | `core/energy.rs` | Energy % (0-100) + danceability |
| Smart Cues | `core/cue_gen.rs` | Intro/drop/breakdown/outro markers |
| Fingerprint | `core/fingerprint.rs` | Audio fingerprint for AcoustID lookup |
| Waveform | `core/waveform.rs` | 10K-point 5-band FFT + peak |

Batch analysis: select tracks → press `A` or click "Analyze" → parallel processing with progress events.

## Camelot Wheel / Harmonic Mixing

- Full Camelot wheel component (CamelotWheel.tsx, 113 lines)
- 24 segments (12 minor A + 12 major B)
- Click any segment to filter library to compatible keys (same, +1, -1, relative major/minor)
- Shows deck track highlighted with glow
- Click center to clear filter
- Used in Library panel (popover) and Practice Mode (inline)

## Key Integrations

| Service | Purpose | Auth |
|---------|---------|------|
| rekordbox | Read master.db (SQLCipher), parse ANLZ files, write tags back | Local file access |
| Serato | Parse library database, read/write crate data | Local file access |
| Beatport | OAuth login, search catalog, pull BPM/key/genre/label | OAuth 2.0 |
| MusicBrainz | Metadata lookup by title/artist | Public API |
| AcoustID | Audio fingerprint → track identification | API key |
| Discogs | Label/catalog metadata | Public API |
| Cloudflare R2 | Cloud backup storage | Bearer token |
| iCloud Drive | Local backup sync | File system |

## Rust Backend (33 modules, ~10K lines)

| Module | Lines | Purpose |
|--------|-------|---------|
| `lib.rs` | 4,200 | Main Tauri command dispatcher (106 commands) |
| `anlz.rs` | 1,130 | Pioneer ANLZ file parsing |
| `health_commands.rs` | 723 | Health audit logic |
| `enrichment.rs` | 617 | Metadata enrichment orchestration |
| `utils.rs` | 567 | Shared utilities |
| `tag_commands.rs` | 545 | Audio file tag read/write |
| `serato.rs` | 475 | Serato library parser |
| `consolidation_commands.rs` | 379 | File organization |
| `waveform.rs` | 354 | FFT waveform engine |
| `set_builder.rs` | 348 | AI set generation algorithm |
| `db.rs` | 349 | SQLite/SQLCipher layer |
| `sync_commands.rs` | 341 | Cross-library sync |
| `beatport.rs` | 322 | Beatport API client |
| `acoustid.rs` | 319 | Fingerprint API |
| `rekordbox.rs` | 288 | rekordbox DB reader |
| `duplicate_commands.rs` | 283 | Duplicate detection |
| `backup_commands.rs` | 279 | Backup operations |
| `key_detect.rs` | 227 | Musical key detection |
| `bpm.rs` | 219 | BPM detection |
| `cue_gen.rs` | 218 | Smart cue generation |
| `enrichment_commands.rs` | 212 | Enrichment endpoints |
| `analyzer/mod.rs` | 209 | Audio decode pipeline |
| `usb_export.rs` | 202 | USB export formatter |
| `playlist_commands.rs` | 188 | Playlist CRUD |
| `fingerprint.rs` | 185 | Audio fingerprinting |
| `credentials.rs` | 184 | Credential storage |
| `library_commands.rs` | 170 | Library discovery |
| `config.rs` | 140 | App configuration |
| `backup.rs` | 154 | Backup file ops |
| `rb_conn.rs` | 132 | rekordbox connection |
| `energy.rs` | 131 | Energy analysis |
| `musicbrainz.rs` | 82 | MusicBrainz client |
| `discogs.rs` | 69 | Discogs client |

## Frontend Dependencies

```
@tauri-apps/api ^2
@tauri-apps/plugin-deep-link ^2.4.7
@tauri-apps/plugin-opener ^2
react ^19.2.4
react-dom ^19.2.4
typescript ~5.9.3
vite ^7.3.1
```

## Rust Dependencies

**Audio**: symphonia 0.5 (MP3/AAC/FLAC/WAV/AIFF), rustfft 6.2, rusty-chromaprint 0.3, lofty 0.22
**Database**: rusqlite 0.31 (bundled-sqlcipher)
**HTTP**: reqwest 0.12 (rustls-tls)
**Crypto**: hmac 0.12, sha2 0.10, base64 0.22
**Desktop**: tauri 2, window-vibrancy 0.7, cocoa 0.25, keyring 3, rfd 0.15
**Utils**: tokio 1, serde/serde_json, chrono 0.4, walkdir 2, regex 1, trash 5, zip 2

## Design System

- **Brand colors**: Amber #E8A93E, Rose #D85C74, Orchid #C47AAC, Indigo #6656B2
- **Brand gradient**: `linear-gradient(135deg, #E8A93E, #D85C74, #C47AAC, #6656B2)`
- **Dark background**: #07070d
- **Glass panels**: bg rgba(10,10,20,0.95), border rgba(255,255,255,0.12), blur(40px)
- **Font**: Plus Jakarta Sans (weights 400-800)
- **Tone**: Confident but not arrogant, technical but approachable

## Known Issues

1. **Waveform visual quality** — FFT-first rendering is new, needs visual QA on retina. The renderer uses fillRect per-bar coloring; may need refinement for Lexicon-level smoothness.
2. **Missing Tags enrichment** — Some tracks return no results from MusicBrainz/AcoustID. Likely query construction or title-cleaning issue at the API level.
3. **Hover preview disabled** — Was causing random audio playback when scrolling the track list. Disabled onMouseEnter trigger, stopPreview still runs on mouseLeave.
4. **Community** — Recently redesigned but backend APIs (social/profile, social/sets, social/discover) need live server testing.
5. **Light theme** — Temporarily disabled in Settings. All new components have light theme CSS rules but the toggle is hidden.

## Test Library Size

- rekordbox: 21,850 tracks, 439 playlists
- Serato: 19,551 tracks, 440 playlists
- Combined (deduped): ~23,810 unique tracks

## Security

- CSP enforced (no unsafe-eval, restricted connect-src)
- Entitlement tokens use HMAC-SHA256 JWT
- rekordbox DB accessed via SQLCipher (encrypted)
- Keychain storage for auth tokens (macOS Keychain)
- File access scoped to music + library directories
- Database lock detection warns when rekordbox is open

## Codebase Stats

- **Total**: ~35K lines across Rust + TypeScript + CSS
- **Tauri commands**: 106
- **React panels**: 14
- **Rust modules**: 33
- **Rust tests**: 56 passing
- **Build time**: ~1 second (Vite), ~3 seconds (Cargo incremental)

## Recent Changes (v0.9.3, March 2026)

62 tasks in one session:
- Waveform v3 engine (10K FFT, peak transients, retina renderer)
- Interactive Camelot Wheel with library filtering
- Hot cue row, smart cue generation
- Batch analysis (keyboard + UI)
- Set Builder v2 (drag reorder, audio preview)
- Practice Mode audio (dual decks + crossfader)
- Community redesign (card-based, three-tier privacy)
- Find Similar Tracks, Export size forecast
- Toast pause-on-hover, stronger delete confirmation
- Aria-labels, aria-sort, keyboard navigation
- rekordbox lock detection, What's New banner
- 40+ error handling fixes, light theme rules
- Sidebar simplified, Commander expanded

## What's Missing (Opportunities)

Per external review (Gemini consultation):
1. **Live Mix Deck Simulator** — two decks, crossfader, EQ, effects
2. **Two-Way Library Sync** — push changes back to rekordbox/Serato
3. **Custom Metadata Fields** — user-defined tags (Vocal, Live Favorite, etc.)
4. **AI Continuous Mix** — generate hours-long mixes with transitions
5. **Energy Sparklines on Sets** — visual "set signature" showing vibe
6. **Anonymized Vibe Sharing** — share set energy arcs without exposing tracklists
7. **"Compare with My Library"** — see which tracks from a public set you already own
8. **Batch Cue Presets** — apply standard cue point templates (Intro/Drop/Outro) across multiple tracks
9. **Performance History** — track which transitions worked/failed over time
