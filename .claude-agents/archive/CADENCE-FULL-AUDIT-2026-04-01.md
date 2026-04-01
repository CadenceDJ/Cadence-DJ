# Cadence DJ — Full Product Audit (2026-04-01)

**Version:** 0.9.3 | **Stack:** Tauri 2 + React 19 + Rust | **Codebase:** ~16K TS + ~10K Rust

---

## Capability Stack Available

| Capability | Status | Notes |
|-----------|--------|-------|
| Tauri 2 desktop runtime | ✓ Active | macOS private API enabled |
| Rust FFT audio analysis | ✓ Active | symphonia + rustfft |
| SQLite (sqlcipher) | ✓ Active | Bundled, encrypted |
| Rekordbox DB read/write | ✓ Active | Direct master.db access |
| Serato crate read/write | ✓ Active | Binary format parsing |
| MusicBrainz API | ✓ Active | HTTP client, no auth required |
| Discogs API | ✓ Active | Requires credentials |
| AcoustID fingerprinting | ✓ Active | Requires API key |
| Beatport API | ✓ Active | Token-based auth |
| lofty tag read/write | ✓ Active | ID3v2/MP4/FLAC/Vorbis |
| Chromaprint fingerprinting | ✓ Active | Via fpcalc binary |
| Cloud backup (R2) | ✓ Active | Vercel env vars configured |
| iCloud Drive sync | ✓ Active | Dual-write local+iCloud |
| Deep link auth | ✓ Active | cadencedj:// scheme |
| TypeScript type checking | ✓ Available | `tsc` |
| Vite build | ✓ Available | Dev + production |

---

## A–Z Product Area Audit

### 1. Library Panel

**Maturity: Functional — high feature density, under-validated at scale**

- **What works:**
  - 3,233-line panel with 50+ columns, sort, filter, search
  - Inline tag editing, batch operations
  - Keyboard-driven: Commander palette, Quick Jump, shortcuts
  - Deck with waveform viewer, cue points, beat grid
  - Camelot wheel harmonic mixing filter
  - Play history tracking (localStorage, 50 entries)
  - Audio playback via blob URL (DOM-attached, Rust-decoded)
  - Drag-and-drop deck loading
  - Column show/hide and resize

- **What is broken/risky:**
  - **Waveform shows empty during async FFT loading** — "pending" stub sets loading=false before real data arrives. User sees blank waveform area with no spinner. Critical UX regression.
  - Panel is 3,233 lines — monolithic, hard to maintain
  - No error boundaries — React crash in one section crashes entire panel

- **Trust gaps:** Waveform reliability on first load without ANLZ cache
- **UX gaps:** No loading feedback for pending waveform; large table may lag on 10K+ libraries (unverified)
- **Runtime validation:** Needs manual test with real library

---

### 2. Health — Missing Files

**Maturity: Functional — strong implementation**

- **What works:**
  - `get_missing_files_with_groups` groups by common root cause
  - Batch relocate with `scan_for_file` across search roots
  - Undo last relocate
  - Working tree diff shows improved fallback: auto-detect home dir for search roots
  - Remove dead references (rekordbox + Serato) safely

- **What is broken:** Nothing code-level. Working tree has a smart improvement to search root defaults.
- **Trust gaps:** Relocate correctness on edge cases (symlinks, network drives)
- **UX gaps:** Could show before/after preview more clearly
- **Runtime validation:** Needs test with actual broken paths

---

### 3. Health — Duplicates

**Maturity: Functional — comprehensive**

- **What works:**
  - `detect_duplicates` command with clustering
  - Auto-clean modes: conservative/balanced/aggressive
  - Per-cluster keep/remove decisions with toggles for RB/Serato/trash
  - Undo support
  - Review phase with clear bucket UI

- **What is broken:** Nothing obvious in code
- **Trust gaps:** Aggressive mode could remove tracks the DJ wants to keep
- **UX gaps:** Review UX could be more visual (show waveform thumbnails?)
- **Runtime validation:** Needs test with real duplicates

---

### 4. Health — Low Quality

**Maturity: Functional — basic**

- **What works:**
  - Bitrate detection and quality threshold (configurable in Settings)
  - Health scan surfaces low-quality files
  - Remove/trash options

- **What is broken:** No upgrade/replace-with-HQ flow exists
- **Trust gaps:** Quality detection is bitrate-only — no actual audio quality analysis
- **UX gaps:** No "find better version" workflow, no provider-assisted replacement
- **Runtime validation:** Needs test with mixed-quality library

---

### 5. Health — Missing Tags

**Maturity: Partial — two separate enrichment paths, API dependency**

- **What works:**
  - Scan detects tracks with missing title/artist/genre/BPM/key
  - BatchEnrichUI: state machine (idle → enriching → reviewing → applying → done)
  - Rust `batch_enrich_tracks`: MusicBrainz + Discogs + AcoustID + Beatport providers
  - Frontend `enrichment.ts`: API-based enrichment via Cadence backend
  - MusicBrainz fix committed (c6d46f0): lowered threshold for empty-artist tracks
  - AcoustID fingerprint fallback for tracks with no metadata
  - Title cleaning heuristics (strip numbering junk)
  - Apply enrichment writes to file tags + rekordbox DB + Serato crates
  - Audit trail: old values captured before writes

- **What is broken/risky:**
  - **Frontend API path requires authentication** — unauthenticated users hit dead end with "Sign in to use metadata lookup"
  - **Two enrichment paths (API vs Rust-local)** create confusion about which runs when
  - The Rust batch path is the fallback but depends on AcoustID API key being present
  - MusicBrainz requires good title/artist to search — if both are empty, even fingerprint might not help
  - Discogs requires stored credentials
  - No clear UX indication of which providers are active/available

- **Trust gaps:**
  - Score matching thresholds (0.55–0.7) may produce false matches
  - Derivative detection (DJ edits, remixes) — good logic but unverified at scale
  - Tag write safety (lofty preserving Serato GEOB frames) — test exists in working tree but not yet committed

- **UX gaps:**
  - No provider status indicator ("MusicBrainz ✓, Discogs ✗, AcoustID ✓")
  - No confidence explanation shown to user
  - Review/apply diff could show more context

- **Runtime validation:** CRITICAL — must test end-to-end with real tracks missing metadata

---

### 6. Health — Stale Tracks (Unplayed)

**Maturity: Functional — renamed and scoped**

- **What works:**
  - Renamed from "Stale Tracks" to "Unplayed in Software" (commit efb6d81)
  - CDJ disclaimer added (play counts from CDJs aren't tracked)
  - Excludes tracks with unknown date_added (commit 0d6266c)
  - Serato session path normalization for accurate play count matching (commit 08c9e11)

- **What is broken:** Nothing obvious
- **Trust gaps:** Play count data quality depends on rekordbox/Serato history completeness
- **UX gaps:** Could show last-played date, age of track
- **Runtime validation:** Needs test with real play history

---

### 7. Health — Sync Conflicts

**Maturity: Partial — UI exists, write safety unclear**

- **What works:**
  - Cross-reference detection between rekordbox and Serato
  - `check_cross_references` command
  - Conflict display in HealthPanel

- **What is broken/risky:**
  - Resolution workflow maturity unclear from code alone
  - Write operations to both RB and Serato simultaneously = high risk surface

- **Trust gaps:** Highest-risk write surface in the app
- **UX gaps:** Conflict resolution preview could be stronger
- **Runtime validation:** CRITICAL — needs test with libraries that exist in both ecosystems

---

### 8. Organize — File Consolidation

**Maturity: Functional — backend complete**

- **What works:**
  - `consolidation_commands.rs` (379 lines): move/copy with reference preservation
  - Collision handling
  - OrganizePanel (699 lines): playlist management, gig/setlist mode
  - Drag-drop track organization

- **What is broken:** Nothing obvious in code
- **Trust gaps:** File moves must update both RB and Serato DB references
- **UX gaps:** Preview destination paths, progress reporting
- **Runtime validation:** Needs test with actual file moves

---

### 9. Waveform / Playback

**Maturity: Implemented — async gap creates visible regression**

- **What works:**
  - WaveformRenderer: Lexicon-quality rendering with frequency coloring
  - 3-band V1, 5-band V2, 10K-resolution V3 with peak transients
  - Source-atop compositing, retina-aware, 60fps playback
  - Waterfall resolution: cache (0ms) → ANLZ (5ms) → FFT background
  - Silent upgrade: ANLZ → FFT replacement via `waveform_ready` event
  - Zoom/scroll with keyboard and mouse wheel
  - Cue points and beat grid overlay

- **What is broken:**
  - **CRITICAL REGRESSION: When no cache/ANLZ exists, "pending" stub returns empty arrays. Frontend sets loading=false. WaveformBar sees bass.length===0 and renders nothing. User sees blank waveform with no feedback until `waveform_ready` fires (could be seconds for large files).**
  - If FFT fails silently (logged to stderr only), waveform stays permanently empty

- **Trust gaps:** FFT error handling — silent failures leave dead waveform
- **UX gaps:** No loading shimmer/skeleton for pending state; no error state for failed FFT
- **Runtime validation:** CRITICAL — must test with files that have no ANLZ cache

---

### 10. Prep / Set Builder

**Maturity: Functional — backend strong, frontend modest**

- **What works:**
  - `set_builder.rs` (348 lines): energy arc, BPM matching, key compatibility
  - PrepPanel (316 lines): track suggestions, metadata display
  - Gig save functionality via OrganizePanel

- **What is broken:** Nothing obvious
- **Trust gaps:** Suggestion quality depends on metadata completeness
- **UX gaps:** Not visually exciting — could benefit from energy arc visualization
- **Runtime validation:** Needs user testing for musical usefulness

---

### 11. Practice Mode

**Maturity: Functional — basic**

- **What works:**
  - PracticePanel (406 lines): BPM transition challenges, mixing exercises
  - Audio playback via AudioPreviewManager
  - Practice stats tracking

- **What is broken:** Nothing obvious
- **Trust gaps:** Audio reliability (same playback pipeline as Library deck)
- **UX gaps:** Feels basic — could be more interactive
- **Runtime validation:** Needs manual test

---

### 12. Stores / Enrichment / Providers

**Maturity: Functional — auth flows present, degradation unclear**

- **What works:**
  - StoresPanel (1,226 lines): Beatport, Traxsource, DJ Download
  - Beatport login/disconnect
  - Track search and preview
  - Auth credential storage via keychain

- **What is broken/risky:**
  - 401 handling improved (commit 99faf46): clears "Sign in" guidance, stops fallback loop
  - Graceful degradation on provider errors needs runtime verification

- **Trust gaps:** Token refresh, session expiry handling
- **UX gaps:** Provider status indicators
- **Runtime validation:** Needs test with real store accounts

---

### 13. Backups

**Maturity: Functional — comprehensive**

- **What works:**
  - BackupsPanel (661 lines): create, browse history, restore
  - Local + iCloud dual-write
  - Cloud backup to R2 with quota management
  - Delete backup, undo operations
  - Backup config persistence

- **What is broken:** Nothing obvious
- **Trust gaps:** Restore verification — does restore actually work correctly?
- **UX gaps:** Could show what changed since last backup
- **Runtime validation:** Needs restore test

---

### 14. Sync

**Maturity: Skeleton — basic status display only**

- **What works:**
  - SyncPanel (489 lines): basic sync status display
  - `sync_commands.rs` (404 lines): backend sync logic
  - Rekordbox/Serato sync status

- **What is broken/risky:** Unclear if full sync workflow is complete or just status display
- **Trust gaps:** Sync writes are the highest-risk operation in the app
- **UX gaps:** Needs explicit preview-before-apply flow
- **Runtime validation:** CRITICAL

---

### 15. Export

**Maturity: Functional — simple**

- **What works:**
  - ExportPanel (191 lines): format selection, directory picker
  - `usb_export.rs`: USB export logic
  - Progress tracking

- **What is broken:** Nothing obvious
- **Trust gaps:** Export completeness and device compatibility
- **UX gaps:** Could show estimated size, verify device space
- **Runtime validation:** Needs test with real USB device

---

### 16. Insights

**Maturity: Skeleton — minimal**

- **What works:**
  - InsightsPanel (219 lines): basic analytics display
  - Top tracks, play count stats

- **What is broken:** Insufficient data to be useful
- **UX gaps:** Needs real analytics visualizations (genre distribution, BPM histogram, etc.)
- **Runtime validation:** Low priority

---

### 17. Community

**Maturity: Skeleton — UI shell only**

- **What works:**
  - CommunityPanel (498 lines): basic UI structure
  - Playlist sharing concept

- **What is broken:** No real functionality
- **UX gaps:** Entire feature needs implementation or removal
- **Runtime validation:** Not blocking

---

### 18. Rekordbox / Serato Write Integrity

**Maturity: Implemented — under-validated**

- **What works:**
  - `rekordbox.rs` (288 lines): direct DB read/write
  - `serato.rs` (478 lines): binary crate format read/write
  - `enrichment_commands.rs`: audit trail with old value capture
  - Tag write via lofty with multi-target (file + RB + Serato)
  - Transaction wrapping for RB writes (commit cb3d613)
  - Replace-audio backup abort safety (commit cb3d613)

- **What is broken/risky:**
  - **Serato GEOB frame preservation test exists in working tree but NOT committed** — this is a critical safety test
  - SQL injection risk flagged in prior audit (2026-03-16) via sqlcipher CLI
  - Path traversal via Serato crate names flagged but may be mitigated

- **Trust gaps:** HIGHEST PRIORITY — tag writes can destroy DJ preparation work
- **UX gaps:** No pre-write backup prompt for destructive operations
- **Runtime validation:** CRITICAL — must verify lofty preserves Serato data

---

### 19. Runtime Truth Assessment

| Level | Description | Areas |
|-------|-------------|-------|
| **Code exists** | Implementation present in codebase | All 19 areas |
| **Statically verified** | TypeScript compiles, Rust compiles | Needs build verification |
| **Runtime verified** | Tested with real data | Waveform (partial), Library (partial) |
| **Manual native validated** | Tested on macOS with real DJ library | NOT DONE for most features |

---

## Critical Regressions (PROMINENT)

### REGRESSION 1: Waveform Empty State — CRITICAL

**Symptom:** User loads a track, waveform area appears blank with no loading indicator.

**Root cause:** `analyze_waveform` returns "pending" stub (empty arrays, duration=0) for tracks without cache/ANLZ data. Frontend sets `loading: false` at this point. `WaveformBar` checks `data.bass.length === 0` and renders nothing. Background FFT runs asynchronously and will eventually emit `waveform_ready` — but during the gap (which can be seconds for large files), the waveform is blank with no visual feedback.

**Fix:** In LibraryPanel.tsx line 1521-1523, check if returned waveform `source === "pending"` and keep `loading: true` until `waveform_ready` fires. Add timeout fallback for FFT failure.

**Files:** `src/panels/LibraryPanel.tsx` (1 file, ~10 lines changed)

### REGRESSION 2: Missing Tags / Enrichment UX Confusion — HIGH

**Symptom:** Users report "Missing Tags feature doesn't work."

**Root cause (probable):** Two enrichment paths exist — API (requires auth) and Rust-local (requires AcoustID key). If user is not authenticated AND has no AcoustID key configured, both paths fail silently or with unclear errors. MusicBrainz-only path was recently fixed (c6d46f0) but requires reasonable title/artist to search. For tracks with NO metadata, the feature appears broken.

**Fix:** Add provider availability indicator. Ensure MusicBrainz path works without auth for tracks that have at least a title. Surface clear error when all providers fail.

**Files:** `src/components/BatchEnrichUI.tsx`, `src/panels/HealthPanel.tsx`, possibly `src-tauri/src/lib.rs`

---

## Highest-Risk Issues (Ranked by Product Impact)

| Rank | Issue | Impact | Effort |
|------|-------|--------|--------|
| 1 | Waveform empty during pending FFT | Every track load without cache shows blank waveform | Small — 1 file, ~10 lines |
| 2 | Serato GEOB preservation test uncommitted | Tag writes may silently destroy DJ prep work | Small — commit existing test |
| 3 | Missing Tags enrichment dead-end for unauthenticated users | Core health feature appears broken | Medium — provider indicator + error messaging |
| 4 | Sync panel is skeleton | Users expect sync to work | Large — full implementation needed |
| 5 | FFT failure produces permanently blank waveform | No error recovery for failed analysis | Small — add error state + retry |
| 6 | No pre-write backup prompt for destructive tag edits | User trust gap | Medium — add confirmation dialog |
| 7 | LibraryPanel 3,233 lines monolithic | Maintainability risk | Large — extract components |
| 8 | Community panel is non-functional | Sets wrong expectations | Small — remove or clearly label "coming soon" |
| 9 | Insights panel too basic | Doesn't deliver value | Medium — add real visualizations |
| 10 | No error boundaries in panels | React crash cascades | Medium — add boundaries per panel |

---

## Execution Plan

### Phase 0: Immediate Regressions / Blockers (1-2 tasks)

**Goal:** Fix the two issues that make Cadence feel broken on first use.

| Task | Description | Files | Verification |
|------|-------------|-------|-------------|
| 0.1 | Fix waveform pending→empty UX | LibraryPanel.tsx | Load track without ANLZ cache, see spinner then waveform |
| 0.2 | Add FFT failure error state with retry | LibraryPanel.tsx | Simulate FFT failure, see error message with retry button |

### Phase 1: Trust / Safety (3-4 tasks)

**Goal:** Ensure no write operation can silently corrupt the user's library.

| Task | Description | Files | Verification |
|------|-------------|-------|-------------|
| 1.1 | Commit Serato GEOB preservation test | anlz.rs (already in working tree) | `cargo test test_lofty_preserves_serato_geob_on_write` |
| 1.2 | Add pre-write backup prompt for batch tag edits | BatchEnrichUI.tsx, HealthPanel.tsx | User sees confirmation before destructive write |
| 1.3 | Audit RB transaction wrapping completeness | enrichment_commands.rs, rekordbox.rs | All RB writes wrapped in transactions |
| 1.4 | Validate HealthPanel search root defaults | HealthPanel.tsx (working tree change) | Missing file relocate works with default paths |

### Phase 2: Health Workflow Completion (4-5 tasks)

**Goal:** Make the Health features feel complete and trustworthy.

| Task | Description | Files | Verification |
|------|-------------|-------|-------------|
| 2.1 | Add provider availability indicator to Missing Tags | BatchEnrichUI.tsx | User sees which providers are active |
| 2.2 | Surface clear enrichment errors (not silent failures) | enrichment.ts, BatchEnrichUI.tsx | Failed enrichment shows reason + suggestion |
| 2.3 | Add enrichment confidence explanation in review | BatchEnrichUI.tsx | User sees why a match was chosen |
| 2.4 | Low Quality → "Find better version" flow | HealthPanel.tsx, StoresPanel.tsx | User can search stores for HQ replacement |
| 2.5 | Sync Conflicts → honest preview + resolution | SyncPanel.tsx, sync_commands.rs | User sees what will change before applying |

### Phase 3: Premium UX / Polish (ongoing)

**Goal:** Make Cadence feel like the premium product it should be.

| Task | Description | Priority |
|------|-------------|----------|
| 3.1 | Extract LibraryPanel into smaller components | High |
| 3.2 | Add React error boundaries per panel | High |
| 3.3 | Insights panel: genre/BPM/key distribution charts | Medium |
| 3.4 | Community panel: label as "Coming Soon" or remove | Low |
| 3.5 | Set Builder energy arc visualization | Medium |
| 3.6 | Export panel: estimated size + device space check | Low |

### Phase 4: Deferred Runtime / Native Validation

**Goal:** Verify every feature works with real DJ libraries on macOS.

| Task | Description |
|------|-------------|
| 4.1 | Manual test: load 1K+ track library, verify performance |
| 4.2 | Manual test: Missing Tags enrichment end-to-end |
| 4.3 | Manual test: backup + restore cycle |
| 4.4 | Manual test: file consolidation preserves all references |
| 4.5 | Manual test: sync conflict resolution |
| 4.6 | Manual test: USB export + CDJ compatibility |

---

## Recommended Immediate Next Task

**Task 0.1: Fix waveform pending→empty UX**

This is the single highest-value fix because:
- It affects EVERY track load for users without ANLZ cache
- It makes the app look broken on first impression
- It's a small, focused change (1 file, ~10 lines)
- It directly impacts the "trustworthy + premium" feeling

**Approach:** Check if waveform source is "pending" and keep loading state active until `waveform_ready` or timeout.
