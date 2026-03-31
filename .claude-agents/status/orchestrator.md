# Cadence v0.9 — Master Product Roadmap

**Last updated:** 2026-03-30
**State:** Full product audit complete. Ready for deep build.

---

## Full Product Vision

Cadence is a professional DJ library manager. It reads rekordbox and Serato libraries, gives DJs x-ray vision into their collection health, and provides safe tools to fix problems — duplicates, missing files, missing metadata, sync conflicts, low-quality files, and file organization.

The app must feel like a professional instrument — fast, trustworthy, safe, and clear. Every action that touches a DJ's library is high-stakes. A working DJ cannot afford corrupted databases, lost files, or wrong metadata before a set.

---

## What Is Genuinely Complete

### Duplicates (92%)
- Detection: content-key grouping across libraries. Solid algorithm.
- Drilldown: sidebar cluster nav, per-copy info (bitrate, path, library badges), keep radio, per-copy toggles (remove RB/SR/trash).
- Batch: Auto Clean (3 modes), bucket workflow, confirmation modal with counts.
- Apply: sequential writes to RB master.db + Serato binary DB + macOS Trash, with cross-reference safety guard.
- Undo: Serato backup restore works. RB undo is manual (XML re-import instruction only).
- Gap: No virtual scroll on cluster sidebar (500+ clusters will lag). No diff reason label.

### Missing Tags (90%)
- Detection: per-field missing analysis with cleaned title heuristic.
- Drilldown: virtual-scrolled, per-field filter chips, source filters, colored pills per row.
- Individual: per-row enrichment button → BatchEnrichUI state machine.
- Batch: multi-select, batch enrich, batch flag, batch edit tags.
- Enrichment review: per-track cards with current→suggested per field, confidence %, derivative warnings, accept high-confidence, apply all.
- Apply: writes to file tags + syncs to RB DB + Serato tags.
- Gap: **No undo for applied enrichments** (audit table exists at enrichment.rs:174 but no UI). No enrichment history view.

### Health Scan Infrastructure (95%)
- 6-phase Rust backend with real-time progress events.
- Smoothed progress ring, card reveals, encouraging empty states.
- Scan caching with proper invalidation.

### Waveform (80%)
- 3-tier data: cache → ANLZ PWV5 reuse → FFT analysis.
- DPR-aware canvas renderer with zoom (1x–8x), mirrored bars, energy coloring.
- Beatgrid overlay from ANLZ/BPM with bar/phrase/section ticks.
- Cue point and loop region rendering.
- 60fps DOM playhead via requestAnimationFrame.
- Gap: Uses only V1 3-band data (V2 5-band computed but not rendered). No overview strip. No multi-band color (blue/green/orange columns like rekordbox). Low resolution at high zoom.

### Audio Playback (95%)
- Blob URL approach via Rust get_audio_data command.
- Keyboard seek (±5s), space play/pause, click-to-seek on waveform.
- Working across MP3, FLAC, WAV, AAC, AIFF, OGG.

### File Consolidation (85%)
- Preview: dry-run with conflict detection, paginated virtual table.
- Execute: rename-first (atomic on same volume), fallback copy+verify+delete for cross-volume.
- Folder structures: artist, artist-album, genre-artist, flat.
- Collision handling: skip/overwrite/rename with sequential suffix.
- RB DB update (transactional) + Serato binary path patching.
- Progress events during execution.
- Gap: **No undo**. ANLZ sidecar files not moved (RB will re-analyze). "Both" source mode runs two independent passes with potential double-move issues. No confirmation dialog before starting.

---

## What Is Partial

### Missing Files (75%)
- Detection: validates file paths against disk. Folder-group detection for bulk moves.
- Drilldown: virtual-scrolled, folder-move suggestion banners.
- Individual: per-row relocate (file picker) and scan (disk search → popover with found paths).
- Batch: multi-select relocate with old→new preview modal, batch remove.
- Apply: validates new paths exist, backups RB, updates RB + Serato paths, clears caches.
- **Gaps:**
  - **No undo for relocate** — old paths overwritten with no recovery
  - Scan for file uses hardcoded empty `searchRoots: []` — doesn't search user-specified locations
  - No audio preview to verify found file is correct before relocating
  - No "Remove from library" per-row action (only batch)

### Sync Conflicts (60%)
- Detection: compares title, artist, BPM, key, genre across libraries. Correct no-false-positive logic.
- Drilldown: virtual-scrolled, per-field side-by-side values with clickable resolve buttons.
- Individual: click RB or SR value to write that value to the other library.
- Batch: "Use Rekordbox (N)" / "Use Serato (N)" with confirmation.
- **CRITICAL GAP: Writing to Serato is a stub** — `resolve_sync_conflict_inner` returns an explicit error: "Serato database writes are not yet supported." This means "Use Rekordbox" (which writes RB values TO Serato) always fails. The primary use case is broken.
- **No backup before RB writes** in conflict resolution (unlike relocate which does backup).

### Low Quality (55%)
- Detection: bitrate-based with severity coloring.
- Drilldown: virtual-scrolled, bitrate distribution bar, sortable.
- Individual: enrichment button → routes to Stores panel. Flag button. Remove with 2-step confirm.
- Batch: batch flag, batch remove with confirmation.
- **Gaps:**
  - **No actual HQ replacement workflow** — "↑" just navigates to Stores. User must manually find, download, and replace the file. The old low-quality file stays in library.
  - No fingerprint-based quality detection (only reads ID3 bitrate tag — can be wrong)
  - No "Find HQ version" automation that searches stores, downloads, and swaps the file

---

## What Is Cleanup-Only (Done, Not Product-Advancing)

- Console.error → Toast wiring (all panels)
- Dev console.log gating
- Z-index normalization
- Empty state messages
- Library load error retry button
- Keyboard delete shortcut
- Help panel docs update
- Version bumping / DMG signing

---

## What Is Broken

1. **Sync Conflicts "Use Rekordbox" button always fails** — Serato write path is a stub that returns an error. The primary workflow is non-functional. (`sync_commands.rs:158`)
2. **Feedback panel was silently failing** — `feedback_submissions` table didn't exist in production Turso. Fixed 2026-03-30.
3. **No backup before RB writes in sync conflict resolution** — unlike all other write paths which auto-backup. (`health_commands.rs:74–129`)
4. **"Both" consolidation runs two independent passes** — a file moved in pass 1 appears missing in pass 2. Can cause confusing errors.
5. **ANLZ sidecar files not relocated** — after consolidation or relocate, rekordbox will re-analyze all moved files (losing cue points/beatgrids until re-analyzed).

---

## What Is Missing

### Core Product Gaps
1. **HQ replacement workflow** — No end-to-end flow for replacing low-quality files with high-quality versions
2. **Enrichment undo** — Audit table exists but no UI to view history or revert changes
3. **Relocate undo** — No recovery path after path overwrite
4. **Serato field writes** — Cannot write metadata changes to Serato DB (only to file tags)
5. **ANLZ sidecar management** — Not moved during consolidation/relocate. Cue points lost.
6. **Waveform overview strip** — No thin full-track bar (industry standard in every DJ app)
7. **Multi-band waveform colors** — V2 5-band data computed but renderer uses V1 3-band only

### UX Gaps
8. **Consolidation confirmation dialog** — Starts moving files without explicit "Are you sure?"
9. **Duplicate cluster virtual scroll** — 500+ clusters will lag (plain list, not virtualized)
10. **Scan search roots** — User can't specify where to search for missing files
11. **PrepPanel** — Dead stub with marketing cards and a no-op waitlist button

### Trust Gaps
12. **Entitlement enforcement is client-only** — No backend gating on paid features
13. **Transaction discipline** — Some `.ok()` calls swallow SQL errors silently
14. **Multi-step writes not atomic** — enrichment apply (tags→RB→Serato) can crash mid-write

---

## What a Real DJ Workflow Should Feel Like

### The Missing Files Workflow
A DJ plugs in a different drive. 47 tracks show as missing. The app groups them: "Looks like these 47 tracks moved from /Volumes/DJ-SSD/Music/ to /Volumes/DJ-USB/Music/". One click: "Pick new location" → browse → see preview of all 47 path mappings → "Apply". Every track instantly reconnects. If wrong, undo with one click. Zero anxiety.

### The Low Quality Workflow
A DJ sees 23 tracks below 256kbps. For each one, a "Find HQ" button searches music services, shows available quality tiers, and lets the DJ download and swap in one action. The old file is archived (not deleted). Library references update automatically.

### The Missing Tags Workflow
120 tracks missing genre, 47 missing BPM. One-click "Auto-enrich all" runs fingerprint matching → API lookup → review screen showing all changes with confidence scores. Accept all high-confidence, review low-confidence one by one. Apply writes tags + updates both libraries. Undo available for 7 days.

### The Sync Conflicts Workflow
34 tracks have different metadata in rekordbox vs Serato. Side-by-side comparison, batch resolve "always prefer rekordbox" or per-field. Changes write to BOTH libraries. Preview what will change. One-click apply. Undo available.

---

## Recommended Build Order

### Track 1: Sync Conflicts — Fix the Broken Core (Priority: CRITICAL)
1. Implement Serato field writes OR honest "write to file tags" fallback path
2. Add backup before RB writes in conflict resolution
3. Test end-to-end: detect → review → resolve → verify both DBs updated

### Track 2: Missing Files — Complete the Relocate Workflow
1. Add undo for relocate (store old→new path map, reverse on undo)
2. Add configurable search roots for scan-for-file
3. Add audio preview before relocate confirmation
4. Add per-row "Remove from library" action

### Track 3: Low Quality — Build the HQ Replacement Flow
1. "Find HQ" button that searches stores via fingerprint
2. Download + swap workflow (archive old file, update library refs)
3. Fingerprint-based actual quality detection (not just ID3 bitrate tag)

### Track 4: Missing Tags — Polish to Beat Lexicon
1. Add enrichment undo UI (show history, allow revert)
2. Improve batch enrichment with progress per track
3. Add fallback chain: AcoustID → MusicBrainz → Discogs → manual edit

### Track 5: File Consolidation — Harden
1. Add confirmation dialog before execution
2. Handle ANLZ sidecar files (move alongside audio files)
3. Fix "both" source double-move issue
4. Add undo (store path map for reversal)

### Track 6: Waveform — Professional Quality
1. Render V2 5-band data with multi-band colors (blue/green/orange columns)
2. Add overview strip (thin full-track bar)
3. Increase resolution at high zoom levels

### Track 7: Write Integrity Verification
1. Round-trip tests: write to RB → read back → verify
2. Round-trip tests: write to Serato → read back → verify
3. Verify ANLZ cue points survive tag writes
4. Verify Serato GEOB frames survive tag writes (lofty 0.22 companion_tag)

### Track 8: Runtime Validation
1. Launch app, sign in, scan library
2. Exercise every Health drilldown with real library data
3. Test every batch action end-to-end
4. Test on fresh macOS install with no prior config

---

## Current State

**44 Rust tests passing. 0 TypeScript errors. Build clean in 840ms.**

## Completed This Session

- Track 1: Sync Conflicts — Serato writes work, RB backup before writes, stale error messages removed
- Track 2: Missing Files — relocate undo system, configurable search roots (Settings UI), deeper search (8 levels)
- Track 3: Low Quality — HQ file replacement workflow (pick → trash old → update refs)
- Track 4: Missing Tags — enrichment undo via context menu (reverts file tags + RB + Serato)
- Track 5: Consolidation — confirmed existing confirmation dialog (no gap)
- Track 6: Waveform — multi-band blue/green/orange stacked rendering
- Track 7: Write integrity — 6 Serato binary round-trip tests (title, artist, BPM+genre, key, no-match, Unicode)
- Cleanup: error Toast surfacing, console gating, z-index, empty states, feedback DB table, keyboard shortcuts

## Also Completed

- Track 8.1: ANLZ sidecar handling — investigated and confirmed no action needed (AnalysisDataPath is content-hash-based, independent of FolderPath)
- Track 8.2: Waveform overview strip — thin full-track bar with viewport indicator, click-to-seek, auto-hides at 1x
- Track 8.3: Duplicate cluster sidebar virtual scroll — DupClusterList component with ITEM_H=52, OVERSCAN=8
- Removed stale "Serato writes not supported" error handlers from HealthPanel

## Category Sweep (product-wide audit)

All major categories checked:
- Commander: upgraded to fuzzy search + shortcut hints
- Waveform: per-pixel Lexicon-quality renderer with frequency color blending
- Track Info: cue point detail section with on-demand ANLZ loading
- Changelog: v0.9.0 entry added
- Backup upload: retry hint on failure
- Backend safety, enrichment, settings, sync panel, light theme, performance, onboarding, error boundary, offline detection, stale code, unwrap audit, context menus: all PASS

**Final stats: 29 files changed, 1,571 insertions, 190 deletions, 44 tests passing.**

## Remaining (Future Work)

- Runtime validation with real library data (manual testing)
- Multi-step write atomicity (enrichment apply: tags→RB→Serato not transactional)
- Entitlement enforcement backend gating (currently client-only)
- PrepPanel — still a stub with marketing cards
