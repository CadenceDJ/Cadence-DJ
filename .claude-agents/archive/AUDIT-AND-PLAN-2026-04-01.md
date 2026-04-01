# Cadence v0.9.3 — Full A-Z Audit & Execution Plan

**Date:** 2026-04-01
**Audited by:** Single-engineer mode (no multi-agent)
**Method:** Full repo inspection — 16,559 lines frontend, ~6,000 lines Rust backend, 30 commits reviewed

---

## A-Z Audit

### 1. Library (LibraryPanel — 3,233 lines)
**Maturity: Functional but under-validated**
- What works: Track table with 35+ columns, resize/reorder/sort, column picker, flex columns, Commander palette, right-click context menu, library source switcher (rb/sr/all), search, batch tag editing
- What is partial: Inline tag editing exists but the "Fix Tags" bridge from Health is awkward
- Trust/safety: batch_write_tags uses lofty — GEOB preservation unknown (test written, needs real Serato files to validate)
- UX gaps: Deck height hardcoded at ~120px, no drag-to-resize

### 2. Health / Missing Files
**Maturity: Partial**
- What works: Detection via Path::exists(), drilldown with truncated paths, "Scan for file" search on disk (scan_for_file command), file picker relocate, batch relocate with preview, remove from library (rb + sr direct DB), batch flag, relocate undo
- What is partial: Search root fallback logic (uncommitted fix in working tree), auto-clear on re-scan missing
- UX gaps: No batch relocate by common prefix detection yet

### 3. Health / Duplicates
**Maturity: Functional but under-validated**
- What works: Detection via content+path matching, cluster browser, per-track keep/remove toggles, recommended keep, bucket system, "Apply" uses direct rb DB DELETE + direct Serato binary rewrite, Auto Clean modes (conservative/balanced/aggressive), cross-reference check before trash, file trashing
- What is partial: Secondary "Export RB Cleanup XML" button still exists (legacy, shouldn't be primary)
- Trust/safety: Direct DB path is correct, XML button is confusing alongside it

### 4. Health / Low Quality
**Maturity: Partial**
- What works: Detection with configurable bitrate threshold, lossless excluded, quality distribution badges, source filter chips
- What is broken: No actions from drilldown — view only, cannot remove or flag
- UX gaps: No "Find HQ version" store search link

### 5. Health / Missing Tags
**Maturity: BROKEN — regression reported by user**
- What works: Detection of incomplete metadata (artist, title, BPM, key, genre), per-field filter chips, enrichment button routes to StoresPanel
- What is broken: **Tags feature does not work.** User reports the enrichment/fix flow fails. The enrichment pipeline involves MusicBrainz lookup → suggestion → apply, but there was a recent fix for "MusicBrainz search returning no results" (commit c6d46f0) and "enrichment 401 → clear Sign in guidance" (commit 99faf46). These fixes may not have fully resolved the issue.
- Trust/safety: apply_enrichment_inner writes to file tags + rb DB + Serato DB, with audit trail. The pipeline exists but the search/match step is unreliable.
- Root cause candidates: (1) MusicBrainz rate limiting or API changes, (2) title cleaning stripping too much, (3) AcoustID lookup returning no matches, (4) enrichment 401s from expired provider tokens

### 6. Health / Stale Tracks (Unplayed in Software)
**Maturity: Partial**
- What works: Detection (play_count == 0, excludes recent adds and unknown dates), CDJ disclaimer, source filter
- What is broken: No actions from drilldown — view only
- UX gaps: No keep/dismiss to suppress from future scans, no archive to playlist

### 7. Health / Sync Conflicts
**Maturity: Functional but under-validated**
- What works: Detection of rb-vs-sr metadata mismatches, field pills in drilldown, per-field resolve buttons (use rb / use sr), batch resolve ("Use rekordbox for all" / "Use Serato for all"), backend resolves directly to rb master.db + Serato DB V2
- What is partial: Custom value editing for conflicts not yet available
- Trust/safety: resolve_sync_field_rb handles title, bpm, artist, key, genre with FK lookups. Serato side uses rewrite_serato_tags binary rewriter.

### 8. Organize / File Consolidator (OrganizePanel — 699 lines)
**Maturity: Functional but under-validated**
- What works: Preview with pagination, execute with cross-device fallback + size verification, per-track conflict resolution, Serato path updates (direct DB), rekordbox path updates (direct DB via UPDATE djmdContent SET FolderPath)
- What is partial: No AnalysisDataPath update after move (ANLZ link may break)
- Trust/safety: Backup created before operations. Path integrity is the main risk if ANLZ paths aren't updated.

### 9. Prep / Set Builder (PrepPanel — 316 lines)
**Maturity: Partial**
- What works: Generate sets by BPM/key/energy/genre with energy arc (buildup/peak/wave/chill), transition compatibility scoring, 10s audio preview, drag reorder
- What is partial: No live compatibility recalculation on reorder, no "regenerate from here", no mini waveform per track
- UX gaps: Flat list design (not cards), uses emoji icons

### 10. Practice Mode (PracticePanel — 406 lines)
**Maturity: Partial**
- What works: Two-track comparison, key/BPM compatibility scoring, Camelot visualization, compatible key suggestions, audio preview for both tracks
- What is partial: No simultaneous dual playback, no mix point detection, no beatgrid alignment, no crossfade simulation
- UX: Basic but functional for comparison

### 11. Stores / Enrichment (StoresPanel — 1,226 lines)
**Maturity: BROKEN — tied to Missing Tags regression**
- What works: Provider connect UI for Spotify/Tidal/Deezer/MusicBrainz/Beatport, connect/disconnect flow, search UI, diff comparison view, apply with audit trail, revert capability
- What is broken: **The enrichment search pipeline is unreliable.** MusicBrainz returns no results for many tracks. AcoustID fingerprint lookup may fail silently. Provider tokens may expire without clear re-auth path.
- Backend: batch_enrich_tracks does parallel provider queries with progress events. merge_provider_results uses provider priority (beatport > musicbrainz > acoustid). jaro_winkler fuzzy matching with scoring.
- Trust/safety: Apply writes to file + rb + sr with old-value capture and audit trail. Revert is available.

### 12. Backups (BackupsPanel — 661 lines)
**Maturity: Functional but under-validated**
- What works: Local backups, iCloud Drive sync (dual-write), cloud R2 upload/download/delete, quota management, auto-sync toggle, backup created before write operations
- Runtime validation gap: Backup integrity verification never tested (backups created but never verified readable)

### 13. Sync (SyncPanel — 489 lines)
**Maturity: Partial**
- What works: Cross-library sync preview with direction picker, rb→Serato (direct binary write), playlist sync (creates .crate files)
- What is partial: Serato→rb uses direct DB INSERT now (was XML), but this path is less tested
- Trust/safety: Preview-before-apply exists

### 14. Export (ExportPanel — 191 lines)
**Maturity: Partial**
- What works: Export library as CSV/JSON, column selection, filename customization
- UX: Minimal but functional

### 15. Insights (InsightsPanel — 219 lines)
**Maturity: Implemented**
- What works: Track count, total size, genre distribution, BPM histogram, key distribution (Camelot wheel colors), decade breakdown, source split (rb/sr), quality distribution, metadata completeness percentages
- UX: Clean dashboard with charts

### 16. Community (CommunityPanel — 498 lines)
**Maturity: Partial**
- What works: Profile creation, DJ profile card
- What is broken: Form-heavy layout, not visual-first. "Needs to feel like Instagram" per PENDING-TASKS.md — currently does not.
- UX: Needs full redesign

### 17. Waveform / Playback
**Maturity: REGRESSION — user reports waveforms are empty**
- What was working: WaveformRenderer (495 lines) with source-atop compositing, frequency-colored segments (green→yellow→red), retina-aware offscreen canvas, 60fps playback viewport scrolling, ANLZ PWV5 read → cache → FFT fallback, seek, zoom with persistence
- What is broken: **Waveforms are now empty.** This is a regression. Possible causes:
  - (1) Waveform cache version mismatch — CACHE_VERSION incremented, old cache rejected, but ANLZ/FFT fallback also failing
  - (2) WaveformRenderer guard `data.bass.length === 0` returning early because data isn't being populated
  - (3) analyze_waveform returning null/empty data — could be ANLZ path resolution failure or FFT decode error
  - (4) The commit "fix: write-safety hardening + waveform regression fix" (a73a63c) suggests a prior waveform regression was attempted to be fixed but may not have fully resolved
- Audio playback: Implemented via Rust get_audio_data → base64 → blob URL → DOM-attached audio element. 60fps playhead via requestAnimationFrame.

### 18. Rekordbox / Serato Write Integrity
**Maturity: Trust/risk gaps remain**
- Rekordbox: Direct master.db writes via bundled sqlcipher (rusqlite with bundled-sqlcipher feature). Reads, deletes, updates all use sqlcipher. sqlcipher status check command exists.
- Serato: Direct binary database V2 rewriting via custom parser (rewrite_serato_tags). Reads from database V2 and .crate files.
- GEOB preservation: **UNKNOWN** — lofty 0.22 tag writes may strip Serato GEOB frames. Test written but needs real files.
- ANLZ operations: ANLZ files are read but never written. Track removal from rb DB doesn't clean ANLZ files (orphaned data, not harmful but messy).
- Backup before write: Implemented for most paths.

### 19. Provider Reliability
**Maturity: Trust/risk gaps remain**
- MusicBrainz: Free, always-on, but rate-limited. Recent fix for "no results" may not cover all cases.
- AcoustID: Chromaprint fingerprinting via fpcalc or rusty-chromaprint. Lookup may fail silently.
- Spotify/Tidal/Deezer: OAuth-based, tokens expire, reconnect flow exists but may not prompt clearly.
- Beatport: Browser-based search only (opens in default browser), no API integration.

### 20. Destructive-Action Safety
**Maturity: Functional but under-validated**
- Cross-reference check before trash: Implemented
- Backup before DB writes: Implemented for most paths
- Confirmation dialogs: Present for account deletion, track removal
- Missing: No one-click undo/rollback UI (backups exist but aren't user-accessible for restore)

### 21. Review/Apply Flows
**Maturity: Partial**
- Duplicates: Full preview → review → bucket → apply flow
- Consolidation: Full preview → execute flow with conflict resolution
- Sync: Preview → apply flow
- Enrichment: Search → diff → apply flow (but search is broken)
- Missing: Health drilldowns for Low Quality, Stale Tracks have no apply actions

### 22. Account / Settings
**Maturity: Implemented**
- Full in-app account management (profile, password, avatar, devices, billing, deletion, OAuth linking)
- Settings: Clear cache, paths display, preferences

---

## Critical Regressions

### REGRESSION 1: Missing Tags / Enrichment Pipeline BROKEN
**Severity: HIGH — core product promise unfulfilled**
The tags feature does not work. Users cannot identify and fix tracks with incomplete metadata. The enrichment search returns no results or fails silently. This breaks the Health → Fix Tags → Apply flow which is one of Cadence's key differentiators.

### REGRESSION 2: Waveforms Are Empty
**Severity: HIGH — core playback feature broken**
Waveforms render as empty/blank when loading tracks. This breaks the deck preview experience and undermines the "premium desktop feel." The waveform engine (ANLZ + FFT + cache) exists but something in the pipeline is failing to deliver data to the renderer.

---

## Highest-Risk Issues (Ranked by Real User Impact)

| # | Issue | Impact | Risk |
|---|-------|--------|------|
| 1 | **Waveform empty regression** | Can't preview tracks visually — core DJ workflow broken | HIGH |
| 2 | **Missing Tags/enrichment broken** | Can't fix metadata — key product promise unfulfilled | HIGH |
| 3 | **GEOB preservation unknown** | Batch tag edits may silently destroy Serato analysis data | CRITICAL (latent) |
| 4 | **Low Quality / Stale drilldowns have no actions** | Health shows problems it can't fix — trust erosion | MEDIUM |
| 5 | **No undo/rollback UI** | Recovery from bad operations requires manual file surgery | MEDIUM |
| 6 | **Community panel is ugly** | First impression of social features is poor | LOW |
| 7 | **ANLZ path not updated after consolidation** | Moved files lose rekordbox analysis link | MEDIUM |
| 8 | **Backup integrity never verified** | Backups may be corrupt — invisible until needed | LOW |

---

## Execution Plan

### Phase 0: Immediate Regressions (do first — unblocks everything)

**Goal:** Fix the two regressions that make the app feel broken.

#### Task 0.1: Fix Empty Waveform Regression
- **Why:** Waveforms are a core visual feature. Empty waveforms make the app look broken.
- **Approach:** Trace the data pipeline: `analyze_waveform` → `load_anlz_waveform` / `analyze_waveform_sync` → cache → WaveformRenderer. Check if data arrives with `bass.length > 0`. Check cache version. Check ANLZ path resolution. Check FFT fallback.
- **Verification:** Load a track in the deck, confirm waveform renders with color bands.
- **Tools:** Bash (cargo test), Read/Grep (code inspection), Chrome DevTools (runtime console)

#### Task 0.2: Fix Missing Tags / Enrichment Pipeline
- **Why:** "Fix your tags" is a core product promise. If it doesn't work, the whole Health feature is undermined.
- **Approach:** Trace the search flow: StoresPanel → batch_enrich_tracks → provider queries (MusicBrainz, AcoustID) → merge_provider_results → suggestions. Check API responses, error handling, title cleaning (strip_remix_info, normalize_for_match).
- **Verification:** Select a track with missing tags → run enrichment → confirm at least MusicBrainz returns a match → apply → verify tags written.
- **Tools:** Bash (cargo test), Read/Grep (code inspection), runtime testing

### Phase 1: Trust & Safety (blocks shipping with confidence)

#### Task 1.1: Verify lofty GEOB preservation
- **Why:** Every batch tag edit could silently destroy Serato analysis. This is a ship-blocker.
- **Approach:** Test already written in anlz.rs. Need real Serato-tagged file to run it. Alternative: read lofty 0.22 source to confirm ID3v2 GEOB handling.
- **Verification:** Test passes with real file, or code-level confirmation from lofty source.

#### Task 1.2: Add actions to Low Quality drilldown
- **Why:** Health shows problems it can't fix — breaks user trust.
- **Approach:** Add "Remove from Library" button using existing remove_rekordbox_track_refs + remove_serato_track_refs. Same pattern as Missing Files.
- **Verification:** Click remove on low-quality track → track removed from rb + sr.

#### Task 1.3: Add actions to Stale/Unplayed drilldown
- **Why:** Same trust issue — detection without action.
- **Approach:** Same "Remove from Library" button pattern.
- **Verification:** Click remove on stale track → track removed.

#### Task 1.4: Remove legacy "Export RB Cleanup XML" button from duplicates
- **Why:** Confusing alongside the working direct DB apply button. Misleads users.
- **Approach:** Remove the button and its invoke call.
- **Verification:** Only "Apply" button visible in duplicate review.

### Phase 2: Health Workflow Completion

#### Task 2.1: Missing Tags → batch editor bridge
- **Why:** "Fix Tags" button should actually enable fixing tags from the Health drilldown.
- **Approach:** Pre-fill selected tracks into LibraryPanel batch editor, open it from Health.

#### Task 2.2: Missing Files batch relocate (common prefix detection)
- **Why:** When a folder is moved, users need "update all paths from X → Y" instead of one-by-one.
- **Approach:** Detect common prefix in broken paths, offer batch update.

#### Task 2.3: Commit uncommitted HealthPanel fix
- **Why:** The search root fallback improvement is good and should be committed.

### Phase 3: Premium UX / Polish

#### Task 3.1: UI audit fixes (top 5 from existing audit)
- Beta Gate emoji → brand icon
- Health drilldown title opacity 0.50 → 0.85
- Health card values opacity 0.35 → 0.55
- Secondary button bg fix
- Nav active left-border accent

#### Task 3.2: Community panel redesign (defer to later — not blocking)

#### Task 3.3: Set Builder v2 (defer — not blocking)

### Phase 4: Deferred / Runtime Validation

- ANLZ path update after consolidation
- Backup integrity verification
- One-click undo/rollback UI
- Serato GEOB parser for cue/waveform/beatgrid reads
- Light theme audit
- Mobile responsiveness for website

---

## Recommended Immediate Next Task

**Task 0.1: Fix Empty Waveform Regression**

This is the single highest-value task because:
1. Waveforms are the most visible feature — empty waveforms make the entire app look broken
2. It's a regression (was working), so the fix should be traceable
3. It blocks any meaningful demo or user testing
4. The commit history shows a prior waveform regression fix attempt (a73a63c) — this needs investigation
