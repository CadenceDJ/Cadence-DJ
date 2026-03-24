# Cadence Release 1 — Feature Plan

## Core Product Rules

1. **DATA SAFETY IS THE BIGGEST THING** — every feature decision filtered through: does this protect the user's library? Does this avoid destructive surprises? Does this preserve existing ecosystem data? Does this make users trust Cadence with their collection?
2. **HEALTH ITEMS MUST BE FULLY ACTIONABLE REPAIR WORKFLOWS** — detection without a repair path is a half-feature. Every Health category must offer a clear next step that fixes the problem, not just shows it.
3. Cadence must beat Lexicon on: seamless rb+sr coexistence, real file consolidation, Health/review/fix workflow, native macOS feel, safer library operations with preview/undo/trust
4. Cadence does NOT need every Lexicon feature for R1
5. Rekordbox support must be truly DB-backed and analysis-backed
6. Pre-analyzed source data reused wherever possible (ANLZ, Serato GEOB, cues, grids, waveforms)
7. Desktop app is the primary account-management surface

---

## Health Actionability — Category-by-Category

Every Health category must be a complete repair workflow: detect → review → act → confirm → verify.

### Missing Files

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect broken paths | **Working** | A (done) | `get_missing_files_tracks` checks `Path::exists()` |
| Show broken path list | **Working** | A (done) | Drilldown with last 3 path segments |
| **Relocate / relink** | **Missing** | **A** | File picker → update path in rb DB + Serato DB + ANLZ reference. Most valuable fix action. |
| **Remove from library** | **Missing from drilldown** | **A** | Track removal functions exist (`remove_rekordbox_track_refs`, `remove_serato_track_refs`) but aren't surfaced from this drilldown |
| **Auto-clear when found again** | **Missing** | **B** | If file reappears at original path on re-scan, silently resolve. Small logic in re-scan path. |
| **Batch relocate** (folder moved) | **Missing** | **B** | Detect common prefix change, offer "update all paths from X → Y" |

**Current status: Detection only.** Must ship: relocate + remove from drilldown.

### Duplicates

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect duplicate groups | **Working** | A (done) | `build_duplicate_clusters` by path + content matching |
| Review with keep/remove | **Working** | A (done) | Full cluster browser, per-track toggles, recommended keep |
| Stage in bucket | **Working** | A (done) | Bucket system with bulk add |
| Apply cleanup (Serato) | **Working** | A (done) | Direct binary DB rewrite |
| **Apply cleanup (rb) via direct DB** | **Missing — uses XML** | **A** | Existing `remove_rekordbox_track_refs` does direct DELETE; UI calls `export_rekordbox_cleanup_xml` instead |
| Auto Clean modes | **Working** | A (done) | Conservative / Balanced / Aggressive |
| Trash files safely | **Working** | A (done) | Cross-ref check before trash |

**Current status: Fully actionable for Serato, partially actionable for rb (XML gap).** Must ship: swap to direct rb DB.

### Low Quality

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect low-bitrate tracks | **Working** | A (done) | Configurable threshold, lossless excluded |
| Show quality distribution | **Working** | A (done) | Bitrate badges, source filter chips |
| **Remove from library** | **Missing from drilldown** | **A** | Same track removal functions exist but not surfaced here |
| **Mark for replacement** | **Missing** | **B** | Flag track, persist flag, show in future sessions |
| **Purchase path** | **Missing** | **B** | Link to search in connected store (Beatport/Spotify) for higher-quality version |
| **Clean replacement flow** | **Missing** | **C** | Find HQ version → replace file → preserve cues/playlists. Complex. |

**Current status: Detection only.** Must ship: remove from drilldown. Strongly should: mark for replacement + store search link.

### Missing Tags

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect incomplete metadata | **Working** | A (done) | Flags missing artist, title, BPM, key, genre |
| Show missing field pills | **Working** | A (done) | Per-field filter chips |
| **Edit tags inline / batch** | **Missing from drilldown** | **A** | Batch editor exists in LibraryPanel but can't be reached from Health |
| **Auto-identify + enrich** | **Missing** | **A** | Audio fingerprint → store lookup → suggest candidate metadata for user review (see Metadata Recovery section). Derivative versions get reference-only matches, not rename suggestions. |
| **Publish to source DBs** | **Partial** | **A** | `batch_write_tags` writes file only; need to also call `publish_tags_to_serato` + `publish_tags_to_rekordbox` |

**Current status: Detection only.** Must ship: batch editor bridge + enrichment path + safe DB publish.

### Stale Tracks

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect unplayed tracks | **Working** | A (done) | play_count == 0, excludes last-30-day adds |
| Show sorted by date added | **Working** | A (done) | Oldest first |
| **Remove from library** | **Missing from drilldown** | **A** | Track removal exists but not surfaced here |
| **Keep / dismiss** | **Missing** | **B** | Mark track as "intentionally kept" so it doesn't reappear in future scans |
| **Archive** | **Missing** | **C** | Move to a "Stale" playlist or folder without deleting |

**Current status: Detection only.** Must ship: remove from drilldown. Strongly should: keep/dismiss.

### Sync Conflicts

| Action | Status | R1 Bucket | Detail |
|---|---|---|---|
| Detect rb-vs-sr metadata mismatches | **Working** | A (done) | Compares title, artist, BPM, key across libraries |
| Show differing fields per track | **Working** | A (done) | Field pills in drilldown |
| **Resolve: use rb value** | **Missing** | **A** | Write rb's value to Serato DB for the conflicting field |
| **Resolve: use sr value** | **Missing** | **A** | Write sr's value to rb DB for the conflicting field |
| **Resolve: edit custom value** | **Missing** | **B** | Open inline editor, write to both |
| **Batch resolve** | **Missing** | **B** | "Use rekordbox for all" / "Use Serato for all" for selected conflicts |

**Current status: Detection only.** Must ship: per-field resolve (use rb / use sr).

---

## Release 1 Safety-Critical Must-Ship List

Ranked by data-integrity risk. These ship or Release 1 does not ship.

| # | Item | Why | Risk if skipped |
|---|---|---|---|
| 1 | **Verify lofty tag writes preserve Serato GEOB** | Silent destruction of Serato analysis data | Hours of DJ prep lost invisibly |
| 2 | **sqlcipher startup check** | All rb writes silently fail without it | User thinks operation succeeded but rb is untouched |
| 3 | **Dup cleanup → direct rb DB** | XML export = broken "seamless" promise | User must manually re-import XML into rekordbox |
| 4 | **Consolidation → direct rb DB UPDATE** | XML export = files moved but rb can't find them | Broken rekordbox library after consolidation |
| 5 | **Preview before every source DB write** | Enrichment/sync/cleanup could write wrong data | Wrong metadata pushed to rb/sr without user knowing |
| 6 | **Backup before every source DB write** | Already implemented for most paths — verify no gaps | Unrecoverable library corruption |
| 7 | **Audio fingerprint for metadata recovery** | Core product req: identify tracks with empty tags | Feature doesn't meet its own promise |
| 8 | **Cross-reference check on all removal paths** | Already implemented — verify coverage | Permanent file deletion when other library still references it |
| 9 | **Safe enrichment publish to source DBs** | Current enrichment writes file only, not rb/sr DBs | Metadata desync between file tags and library databases |
| 10 | **Durable analysis with freshness guard** | Already implemented — protect against stale data | Stale cached results shown as current truth |

## Health Actionability Must-Ship List

Every Health category must have at least one real fix action in R1.

| # | Category | Must-Ship Actions | Current Status | Effort |
|---|---|---|---|---|
| 1 | **Duplicates** | Keep/remove with direct rb DB write | Partial — UI calls XML | Tiny (1-line swap) |
| 2 | **Missing Tags** | Bridge to batch editor + enrichment identify+suggest | Detection only | Small (~30 lines) |
| 3 | **Missing Files** | Relocate file picker + remove from library | Detection only | Medium (~100 lines) |
| 4 | **Sync Conflicts** | Per-field resolve (use rb / use sr) | Detection only | Medium (~80 lines) |
| 5 | **Stale Tracks** | Remove from library from drilldown | Detection only | Small (~20 lines) |
| 6 | **Low Quality** | Remove from library from drilldown | Detection only | Small (~20 lines) |

## Cadence vs Lexicon — Release 1 Feature Matrix

### Legend

- **Status**: Working / Partial / Missing / Unreliable
- **Safety**: How much this feature affects trust in Cadence with the user's library
- **Bucket**: A = Must ship R1 / B = Strongly should ship R1 / C = Defer to R1.1+ / D = Intentionally skip

---

### 1. DATA SAFETY & TRUST

| Feature | User Value | Lexicon | Cadence Status | Safety Impact | Risk if Bad | Bucket |
|---|---|---|---|---|---|---|
| **Backup before every write** | Users trust you won't destroy their data | Yes | **Working** — backups created before rb/sr modifications | CRITICAL | Total trust loss | A |
| **Preview before apply (Health)** | See exactly what will change before committing | Partial | **Working** — duplicate review has full preview+bucket flow | HIGH | Accidental deletion | A |
| **Preview before apply (Consolidation)** | See file moves before executing | Yes | **Working** — paginated preview table | HIGH | Files in wrong place | A |
| **Preview before apply (Sync)** | See what will be added/changed before sync | Yes | **Working** — full preview with tabs | HIGH | Unwanted library changes | A |
| **Non-destructive by default** | Never modify source without explicit action | Partial | **Working** — all writes require explicit user action | CRITICAL | Silent data loss | A |
| **Preserve rb ANLZ data (waveforms/cues/grids)** | Don't break what rekordbox already analyzed | Yes | **Missing** — ANLZ files never read, not actively preserved during operations | CRITICAL | Loss of hours of DJ prep work | A |
| **Preserve Serato embedded analysis** | Don't break Serato's analysis tags in audio files | Yes | **Partial** — Serato DB writes are correct, but batch tag writes via lofty could strip GEOB tags | HIGH | Loss of Serato analysis | A |
| **Safe file consolidation with path integrity** | Moving files updates ALL references correctly | Yes | **Partial** — Serato direct, rb uses XML export (not direct DB) | CRITICAL | Orphaned files, broken library | A |
| **Durable analysis cache** | Analysis survives relaunch, doesn't corrupt source | N/A | **Working** — SQLite + freshness guard | MEDIUM | Stale data shown as current | A |
| **Explicit warnings before irreversible actions** | User knows what's about to happen | Partial | **Working** — delete account, track removal have confirmations | HIGH | Regret, support tickets | A |
| **Clear Cache / reset path** | User can start fresh if something goes wrong | N/A | **Working** — Settings → Clear Cache deletes analysis.db | MEDIUM | Stuck in bad state | A |
| **Cross-reference safety check** | Don't trash a file still referenced by other library | N/A | **Working** — `check_cross_references` before trash | CRITICAL | Permanent file loss | A |
| **sqlcipher presence check** | Don't silently fail on rb writes | N/A | **Missing** — errors only surface mid-action | HIGH | User thinks write succeeded | A |
| **Undo / rollback after apply** | Revert a bad operation | Yes | **Missing** — backups exist but no one-click restore | HIGH | Recovery requires manual file surgery | B |
| **Verify lofty tag writes preserve Serato GEOB** | Batch tag editing doesn't strip Serato data | N/A | **Unknown** — not tested | CRITICAL | Silent Serato data loss | A |

---

### 2. REKORDBOX DB-BACKED SUPPORT

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Read tracks from master.db** | See all rb tracks with full metadata | Yes | **Working** — sqlcipher decrypt → rusqlite read, full JOINs | — | A (done) |
| **Read playlists from master.db** | See playlist hierarchy + membership | Yes | **Working** — djmdPlaylist + djmdSongPlaylist | — | A (done) |
| **Write tags directly to master.db** | Edit metadata seamlessly | Yes | **Working** — sqlcipher CLI in-place SQL, FK inserts | HIGH | A (done) |
| **Remove tracks from master.db** | Clean duplicates seamlessly | Yes | **Working** — direct DELETE with cascade (content, playlists, cues) | HIGH | A (done) |
| **Update paths in master.db** (consolidation) | Move files seamlessly | Yes | **Missing** — uses XML export instead of direct UPDATE | HIGH | A |
| **Add tracks to master.db** (sync from Serato) | Sync seamlessly | Yes | **Missing** — uses XML export instead of direct INSERT | HIGH | B |
| **Duplicate cleanup via direct DB** | Clean dupes seamlessly | Yes | **Missing** — UI calls XML export instead of existing direct DELETE function | HIGH | A |
| **Read cue points from DB** (djmdCue) | Show user's cue markers | Yes | **Missing** — never read | MEDIUM | B |
| **Read track colors** (djmdColor) | Show user's color labels | Yes | **Missing** — never read | LOW | C |
| **Read MyTag** | Show user's custom tags | Yes | **Missing** | LOW | D |
| **Read play history** (djmdHistory) | Richer stale-track detection | Yes | **Missing** | LOW | D |

---

### 3. REKORDBOX ANLZ DATA

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Read AnalysisDataPath from DB** | Map tracks → ANLZ files | Yes | **Missing** — column not in SELECT | — | A |
| **Read color waveform (PWV3/PWV5)** | Instant waveform, matches rb display | Yes | **Missing** — recomputes via FFT (~3-5s per track) | MEDIUM | A |
| **Read beat grid (PQTZ/PQT2)** | Accurate beats, honors user corrections | Yes | **Missing** — no beat grid displayed | HIGH | A |
| **Read cue points (PCOB/PCO2)** | Show hot cues in deck | Yes | **Missing** — cues never read from ANLZ | HIGH | A |
| **Read phrase analysis (PSSI)** | Show song structure (intro/verse/drop) | Yes | **Missing** | LOW | C |
| **Fall back to FFT only when no ANLZ** | Support unanalyzed tracks | N/A | **Working** — current behavior, becomes fallback | — | A (done) |

---

### 4. SERATO SUPPORT

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Read tracks from database V2** | See all Serato tracks | Yes | **Working** — custom binary parser | — | A (done) |
| **Read crates** | See Serato crate structure | Yes | **Working** — .crate file parser | — | A (done) |
| **Write to database V2 (remove tracks)** | Clean duplicates seamlessly | Yes | **Working** — direct binary rewrite | HIGH | A (done) |
| **Write to database V2 (update paths)** | Consolidation seamlessly | Yes | **Working** — `update_serato_paths` | HIGH | A (done) |
| **Add tracks to database V2** (sync from rb) | Sync seamlessly | Yes | **Working** — appends otrk blocks | MEDIUM | A (done) |
| **Read Serato Overview waveform (GEOB)** | Instant Serato waveform display | Yes | **Missing** — recomputes via FFT | LOW | B |
| **Read Serato cue points (Markers2 GEOB)** | Show user's Serato cues | Yes | **Missing** | MEDIUM | B |
| **Read Serato beat grid (BeatGrid GEOB)** | Accurate Serato beat display | Yes | **Missing** | MEDIUM | B |
| **Verify tag writes preserve GEOB tags** | Don't destroy Serato analysis | N/A | **Unknown** — needs testing | CRITICAL | A |

---

### 5. HEALTH / ANALYSIS / FIX WORKFLOWS

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Run full library analysis** | Understand library health | No equivalent | **Working** — 6-phase analysis with progress | — | A (done) |
| **Persist analysis across relaunch** | Don't re-analyze every session | No equivalent | **Working** — SQLite + freshness guard | — | A (done) |
| **Missing Files drilldown** | See broken paths | Similar | **Working** — list view | — | A (done) |
| **Missing Files relocate action** | Fix broken paths | Yes | **Missing** — view only, no relocate dialog | MEDIUM | A |
| **Duplicates review + cleanup** | Clean duplicates with preview | Similar | **Working** — full review/bucket/apply flow | — | A (done) |
| **Duplicate cleanup via direct rb DB** | Seamless rb cleanup | Yes | **Missing** — uses XML export | HIGH | A |
| **Low Quality review** | See low-bitrate tracks | No equivalent | **Working** — view only | — | A (done) |
| **Low Quality actions** | Remove or replace bad tracks | No | **Missing** — no action from drilldown | LOW | C |
| **Missing Tags review** | See incomplete metadata | Similar | **Working** — view only | — | A (done) |
| **Missing Tags → batch editor bridge** | Fix tags from Health view | No | **Missing** — editor exists but unreachable from drilldown | MEDIUM | A |
| **Stale Tracks review** | See unplayed tracks | No equivalent | **Working** — view only | — | A (done) |
| **Stale Tracks remove action** | Clean dead weight | No | **Missing** — no action from drilldown | LOW | C |
| **Sync Conflicts review** | See rb-vs-sr mismatches | No equivalent | **Working** — view only | — | A (done) |
| **Sync Conflicts resolve action** | Fix mismatches inline | No | **Missing** — no resolve action | MEDIUM | B |

---

### 6. FILE CONSOLIDATION

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Preview file moves** | See what will move before committing | Yes | **Working** — paginated preview | — | A (done) |
| **Execute consolidation** | Move scattered files to clean structure | Yes | **Working** — rename with cross-device fallback + size verify | HIGH | A (done) |
| **Update Serato paths after move** | Serato still finds files | Yes | **Working** — direct DB rewrite | HIGH | A (done) |
| **Update rb paths after move (direct DB)** | rb still finds files | Yes | **Missing** — uses XML export | CRITICAL | A |
| **Conflict resolution** | Handle duplicate filenames | Partial | **Working** — per-track conflict resolution in preview | — | A (done) |

---

### 7. IMPORT / MIGRATION / SYNC

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Cross-library sync preview** | See what's different between rb and sr | Yes | **Working** — full direction picker + preview | — | A (done) |
| **Sync Serato → rb (direct DB)** | Add missing tracks seamlessly | Yes | **Missing** — uses XML export | HIGH | B |
| **Sync rb → Serato** | Add missing tracks seamlessly | Yes | **Working** — direct binary write | — | A (done) |
| **Playlist sync** | Sync playlists across libraries | Yes | **Working** — creates .crate files for Serato | — | A (done) |

---

### 8. ACCOUNT / BILLING / DEVICES

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Full account management in-app** | Don't need web portal | No (web only) | **Working** — profile, password, avatar, devices, billing, deletion, OAuth linking | — | A (done) |
| **Device management** | See/deactivate devices | Web only | **Working** — full list + deactivate | — | A (done) |
| **Direct Stripe billing** | Manage subscription seamlessly | Web only | **Working** — direct portal link | — | A (done) |

---

### 9. LAUNCH / ONBOARDING / SHELL

| Feature | User Value | Lexicon | Cadence Status | Safety | Bucket |
|---|---|---|---|---|---|
| **Instant launch (no blank window)** | Professional first impression | N/A | **Working** — pre-splash shell | — | A (done) |
| **Full onboarding flow** | Guided first-run setup | No | **Working** — 9 steps with permissions recovery | — | A (done) |
| **Snappy library switching** | No freeze when switching rb/sr/all | N/A | **Working** — startTransition + _normPath + filter/sort split | — | A (done) |
| **Resizable/reorderable/persisted columns** | Customizable track table | Yes | **Working** — full implementation | — | A (done) |
| **Audio playback with waveform** | Preview tracks in-app | Yes | **Working** — symphonia decode + FFT waveform + seek | — | A (done) |
| **Instant waveform from ANLZ** | No 3-5s wait per track | Yes | **Missing** — always recomputes from audio | MEDIUM | A |

---

## Release 1 Safety-Critical Must-Ship List

These features MUST ship because they directly affect data safety and user trust:

1. **Verify lofty tag writes preserve Serato GEOB tags** — if batch editing strips Serato analysis, users lose hours of work silently
2. **sqlcipher presence check on startup** — all rb writes fail silently without it
3. **Duplicate cleanup → direct rb DB write** (swap XML export → existing direct DELETE) — the function exists, UI calls the wrong one
4. **Consolidation → direct rb DB path update** — UPDATE FolderPath via sqlcipher instead of XML export
5. **Read AnalysisDataPath from rb DB** — unlocks all ANLZ file access
6. **Read ANLZ cue points (PCOB/PCO2)** — preserve user's cue markers; deleting a track that still has cues without showing them is a trust gap
7. **Read ANLZ beat grid (PQTZ/PQT2)** — preserve user's corrected beat grids
8. **Read ANLZ color waveform (PWV3/PWV5)** — instant waveform that matches rekordbox
9. **Missing Files relocate action** — the most actionable Health finding has no fix path
10. **Missing Tags → batch editor bridge** — "Fix Tags" button that doesn't fix tags is a trust violation
11. **Audio fingerprinting for metadata recovery** — core product requirement: identify tracks even when tags are empty/wrong

---

## Top Data-Integrity Risks

| # | Risk | Severity | Current State |
|---|---|---|---|
| 1 | **lofty batch tag writes may strip Serato GEOB tags** | CRITICAL | Unknown — never tested. lofty's ID3 writer may not preserve non-standard GEOB frames |
| 2 | **Consolidation XML export path loses rb data** | HIGH | rb path updates require manual XML re-import; if user doesn't re-import, rb library is broken |
| 3 | **Duplicate XML cleanup path loses rb data** | HIGH | Same as above — user must manually re-import cleaned XML |
| 4 | **No ANLZ-aware operations** | MEDIUM | Track removal deletes djmdCue from DB but doesn't touch ANLZ files — orphaned analysis data |
| 5 | **sqlcipher not installed → silent rb write failures** | HIGH | User clicks "Apply" and nothing happens in rb; only Serato side is updated |
| 6 | **Consolidation doesn't update rb AnalysisDataPath** | MEDIUM | Files moved but ANLZ link is broken — rb can't find analysis data for moved tracks |
| 7 | **No backup verification** | LOW | Backups are created but never verified readable; corruption would be invisible |
| 8 | **Enrichment writes to file but not source DBs** | MEDIUM | StoresPanel apply writes audio file tags only — rb/sr DBs are not updated, creating metadata desync |
| 9 | **No content-based identity for enrichment cache** | MEDIUM | If enrichment results were cached by path, file moves would orphan cached results |

---

## Top 10 Competitive Blockers vs Lexicon

| # | Gap | Why It Matters | Effort |
|---|---|---|---|
| 1 | No ANLZ waveform read | 3-5s wait per track vs instant in Lexicon | Medium (ANLZ parser ~200 lines) |
| 2 | No cue point display | DJs can't see their hot cues — a core workflow | Medium (ANLZ parser + UI) |
| 3 | No beat grid display | Inaccurate beat alignment undermines mixing prep | Medium (ANLZ parser + UI) |
| 4 | Consolidation doesn't update rb DB directly | Manual XML re-import breaks "seamless" promise | Small (same sqlcipher pattern) |
| 5 | Dup cleanup doesn't update rb DB directly | Same issue — XML export is not seamless | Tiny (function swap) |
| 6 | No Serato cue/waveform read | Serato users don't see their analysis | Medium (GEOB parser) |
| 7 | Health drilldowns are view-only | Can see problems but can't fix them inline | Small-Medium per action |
| 8 | No undo/rollback UI | Backups exist but aren't user-accessible | Medium |
| 9 | No track color display | Missing a key rb organizational tool | Small |
| 10 | No phrase/structure display | Missing rb's song structure analysis | Medium |

---

## Top 10 Easiest High-Impact Wins

| # | Win | Impact | Effort | Files |
|---|---|---|---|---|
| 1 | **Dup cleanup → direct rb DB** (function swap) | Seamless rb cleanup | 1 line | `HealthPanel.tsx` |
| 2 | **Add AnalysisDataPath to rb read query** | Unlocks all ANLZ access | 1 line | `lib.rs:827` |
| 3 | **sqlcipher check on startup** | Prevents silent failures | ~20 lines | `lib.rs`, `AppShell.tsx` |
| 4 | **Missing Tags → batch editor bridge** | "Fix Tags" actually fixes tags | ~15 lines | `HealthPanel.tsx` |
| 5 | **Consolidation → direct rb DB UPDATE** | Seamless file moves | ~30 lines | `lib.rs` |
| 6 | **Verify lofty preserves Serato GEOB** | Prevent silent data loss | Test only | Manual test |
| 7 | **Console warning cleanup** | Professional production build | Done this session | — |
| 8 | **Sync Conflicts count fix** | Sidebar matches drilldown | Done this session | — |
| 9 | **Health persistence + freshness** | Analysis survives relaunch | Done this session | — |
| 10 | **Account parity** | Full in-app account management | Done this session | — |

---

## Recommended Build Order

### Phase A — Safety & Trust Foundation (do first, blocks everything)

1. Verify lofty tag writes preserve Serato GEOB (test, not code)
2. sqlcipher startup check + install prompt
3. Dup cleanup → direct rb DB (1-line swap)
4. Consolidation → direct rb DB path UPDATE
5. Add AnalysisDataPath to rb read query

### Phase B — ANLZ / Waveform / Cue Data (core seamless feel)

6. ANLZ parser: color waveform (PWV3/PWV5) read
7. ANLZ parser: cue points (PCOB/PCO2) read + deck display
8. ANLZ parser: beat grid (PQTZ/PQT2) read + display
9. Fall back to FFT only when no ANLZ data exists

### Phase C — Health Actionability (every category gets a real fix action)

10. Surface track removal in ALL Health drilldowns (Missing Files, Low Quality, Stale Tracks) — shared "Remove from library" action using existing `remove_rekordbox_track_refs` + `remove_serato_track_refs`
11. Missing Tags → batch editor bridge (pre-fill selected tracks)
12. Missing Files → relocate action (file picker → update path in rb DB + Serato DB)
13. Sync Conflicts → per-field resolve (use rb value / use sr value → write to other DB)
14. Low Quality → "Find in store" link (open search in connected store for HQ version)
15. Track removal from main library table (right-click → Remove)

### Phase C.5 — Metadata Recovery & Enrichment (R1 must-ship)

16. Chromaprint audio fingerprint generation (Rust: `rusty-chromaprint` or `fpcalc` FFI)
17. AcoustID → MusicBrainz lookup for fingerprint-identified tracks
18. Health "Missing Tags" → StoresPanel bridge (pre-fill from tags or fingerprint result)
19. Provider trust weighting in analyze API
20. Publish enriched tags to rb DB + Serato DB safely (preview-first, explicit apply, source-aware)
21. Enrichment caching/persistence in analysis.db (content-hash keyed)

### Phase D — Serato Analysis Reads

22. Serato GEOB waveform overview read
23. Serato cue points (Markers2) read
24. Serato beat grid read

### Phase E — Advanced Sync & Repair

25. Sync Serato → rb via direct DB INSERT
26. Sync Conflicts → batch resolve ("Use rb for all" / "Use sr for all")
27. Missing Files → batch relocate (detect common prefix change)
28. Low Quality → mark for replacement (persist flag, show in future sessions)
29. Stale Tracks → keep/dismiss (suppress from future scans)
30. Undo/rollback UI for applied operations

### Phase F — Polish (R1.1+)

31. Batch enrichment scan + review UI
32. Beatport / Beatsource API integration
33. Track color display (rb + Serato)
34. Phrase/structure display (PSSI)
35. Light theme CSS audit
36. MyTag read
37. Play history read
38. One-click backup restore
39. Low Quality → clean replacement flow (find HQ → replace → preserve cues/playlists)
40. Missing Files → auto-clear when found again on re-scan

---

## Summary

**What Cadence already does well (keep/protect):**
- Full rb + sr library read from actual databases
- Direct rb DB writes for tags + track removal
- Full Serato direct writes for all operations
- Complete Health analysis pipeline with persistence
- Full account management in-app
- Professional launch + onboarding + shell quality
- Safety-first design (backups, previews, confirmations)

**What must change for Release 1:**
- Stop using XML export for rb operations (3 paths to convert)
- Read ANLZ files for instant waveform + cues + beat grids
- Make every Health category a full repair workflow, not just a report
- Add audio fingerprinting for metadata recovery from empty/bad tags
- Verify Serato GEOB tag preservation
- Add sqlcipher startup check

**What makes Cadence beat Lexicon:**
- Better Health/analysis workflow (Lexicon has nothing equivalent)
- Better native macOS feel
- Better safety/trust model (preview → confirm → backup → apply)
- Better account management (full in-app vs web-only)
- Durable analysis that survives relaunch
- File consolidation with preview + conflict resolution
- Metadata recovery / enrichment from connected stores

---

## 10. METADATA RECOVERY / ENRICHMENT

### Core Requirement

Cadence must recover missing metadata even when title, artist, or album tags are absent or wrong — by identifying the track from the audio itself, then suggesting candidate metadata from connected music stores for user review. For DJ derivative versions (edits, remixes, bootlegs, etc.), fingerprint/store matches against the original are reference only — the local version's identity is preserved.

### Current State Audit

| Component | Status | Detail |
|---|---|---|
| **Store search (text-based)** | **Working** | StoresPanel has full search across Apple Music, Spotify, SoundCloud, Tidal, Deezer, MusicBrainz. OAuth connections for Spotify + SoundCloud. |
| **Cross-service metadata analyze** | **Working** | `POST /api/metadata/analyze` takes title+artist, searches all connected services, returns field-by-field diff with confidence scores + before/after comparison |
| **Diff preview UI** | **Working** | StoresPanel shows per-field toggles (title, artist, album, genre, year, BPM, key, label) with current vs suggested, confidence %, and checkbox per field |
| **Apply selected changes** | **Working** | Calls `batch_write_tags` to write selected fields to audio file. Per-field apply with explicit user approval |
| **Provider connections (OAuth)** | **Working** | Spotify, SoundCloud, Tidal, Apple Music connections with encrypted token storage |
| **Beatport / Beatsource** | **Missing** | Logos exist in assets but no API integration. No search or enrichment. |
| **Audio fingerprinting (Shazam-like)** | **Missing** | No chromaprint, acoustid, or any audio fingerprint library. `symphonia` is available for decoding but no fingerprint generation. |
| **Batch enrichment (analyze whole library)** | **Missing** | Current flow is single-track: enter title+artist manually. No "scan all tracks with missing tags" batch mode. |
| **Enrichment result caching** | **Missing** | No cache. Every analyze call re-queries all services. |
| **Enrichment result persistence** | **Missing** | Results don't survive page navigation, let alone relaunch. |
| **Provider trust weighting** | **Partial** | `best_score` is computed from fuzzy matching but all providers are weighted equally. No Beatport-is-more-trusted-than-SoundCloud logic. |
| **Handle empty/bad tags** | **Missing** | `handleAnalyze` requires title AND artist — won't run if either is empty. Can't identify tracks with missing tags. |
| **Publish enriched tags to rb/sr** | **Partial** | `batch_write_tags` writes to audio file only. `publish_tags_to_serato` and `publish_tags_to_rekordbox` exist but aren't called from the enrichment flow. |

### What already exists (reusable)

1. **Full multi-service search API** (`/api/metadata/analyze`) — queries 6 services in parallel, aggregates results
2. **Diff engine** — field-by-field comparison with confidence scoring
3. **StoresPanel UI** — diff preview with per-field toggles, before/after display
4. **Tag write pipeline** — `batch_write_tags` (file) + `publish_tags_to_serato` (DB) + `publish_tags_to_rekordbox` (DB)
5. **OAuth token management** — encrypted storage for Spotify, SoundCloud, Tidal, Apple Music
6. **Audio decoding** — `symphonia` already decodes all major formats for waveform analysis

### What's missing

1. **Audio fingerprinting** — need chromaprint/acoustid or equivalent to identify tracks when tags are empty/wrong
2. **Batch mode** — scan all tracks with missing/incomplete tags, queue enrichment
3. **Caching layer** — cache enrichment results per file (keyed by audio content hash)
4. **Persistence** — store enrichment results in analysis.db
5. **Trust weighting** — provider-specific confidence multipliers
6. **Bridge from Health → Enrichment** — "Missing Tags" drilldown should offer "Auto-identify & Enrich"
7. **Publish to source DBs** — after enrichment, write to rb DB + Serato DB, not just audio file

### Provider Trust Matrix

| Provider | Trust Level | Why | R1 Status |
|---|---|---|---|
| **Beatport** | Highest | Official DJ store, accurate genre/BPM/key | Missing — needs API integration |
| **Beatsource** | Highest | Same catalog as Beatport, open-format | Missing — needs API integration |
| **Apple Music** | High | Massive catalog, reliable metadata | Working (iTunes Search API) |
| **Spotify** | High | Massive catalog, audio features (BPM, key, energy) | Working (OAuth + Web API) |
| **Tidal** | Medium | Good catalog, less DJ-specific | Working (client_credentials) |
| **Deezer** | Medium | Good international catalog | Working (public API) |
| **MusicBrainz** | Medium | Community-curated, ISRC matches | Working (public API) |
| **SoundCloud** | Low | User-uploaded, unreliable metadata | Working (OAuth) |
| **AcoustID/Chromaprint** | Backbone | Audio fingerprint → MusicBrainz ID | Missing — needed for empty-tag tracks |

### Matching / Confidence Strategy

**Tier 1 — Tags present (current flow):**
- Search services by title + artist
- Fuzzy-match results against current metadata
- Score by field agreement across providers
- High confidence if 3+ providers agree

**Tier 1.5 — Title cleaning (always runs first):**

Title cleaning removes junk only — never meaningful musical identity.

**Strip (junk):**
- Numbering prefixes: `/^\d{1,3}[\.\-\s]+/`, `/^[A-Z]\d[\.\-\s]+/` (vinyl side markers like "A1 ")
- Leading/trailing dashes, dots, underscores used as separators
- Filename noise: file extensions in title, encoding artifacts, `_` → space
- Collapse whitespace, trim

**Normalize (safe transforms):**
- Casing: all-caps or all-lower → Title Case; preserve mixed-case
- If stripping leaves < 2 chars, treat title as empty → force Tier 2

**NEVER strip — protected version markers (case-insensitive match):**
- `edit`, `remix`, `rework`, `mashup`, `bootleg`, `VIP`
- `intro`, `outro`, `intro edit`, `outro edit`
- `extended mix`, `extended`, `club mix`, `radio edit`
- `instrumental`, `acapella`, `a cappella`
- `re-drum`, `redrum`, `flip`, `rework`
- `dub`, `dub mix`, `original mix`
- Parenthesized or bracketed variants: `(DJ Edit)`, `[Club Mix]`, `- Remix`, etc.
- Any `feat.` / `ft.` / `featuring` artist credits

**Examples:**
```
"03 - strobe dj edit"           → "Strobe DJ Edit"         (strip number, preserve "DJ Edit")
"A1 Blue Monday (Re-Drum)"     → "Blue Monday (Re-Drum)"  (strip vinyl marker, preserve version)
"01_midnight_city_extended"     → "Midnight City Extended"  (strip number, underscores → spaces)
"Track 1"                       → "" → force Tier 2        (nothing meaningful remains)
"04 - Opus (Club Mix)"         → "Opus (Club Mix)"         (strip number, preserve mix type)
"STROBE (INTRO EDIT)"          → "Strobe (Intro Edit)"     (normalize caps, preserve version)
```

**Tier 2 — Tags empty/wrong (new capability needed):**
- Generate audio fingerprint via chromaprint
- Look up AcoustID → get MusicBrainz recording ID
- Use MBID to get canonical title + artist
- Then fall through to Tier 1 search with recovered title + artist
- Lower initial confidence; boosted if multiple providers confirm

**DJ Derivative Version Rule (CRITICAL — applies to all tiers):**

Edits, remixes, mashups, bootlegs, re-drums, VIPs, intros/outros, extended mixes, club mixes, radio edits, instrumentals, acapellas, flips, reworks, dubs, and all other DJ-specific versions are **distinct track identities** — they are NOT the original song.

**Detection signals that a file is a derivative version:**
- Duration mismatch vs fingerprint match (>15% or >30s difference)
- Local title/filename contains a protected version marker (see Tier 1.5 list)
- Fingerprint confidence is partial (matches a segment but not the full track)
- Artist credit differs from the fingerprint match's artist

**When fingerprint/store match identifies only the likely original or sampled track:**
1. **Never rename the file to the original** — the local file is not that track
2. **Preserve the cleaned local version title** — title cleaning output is the primary identity
3. **Show "Possible original/reference: [title] by [artist]"** as a separate informational field — clearly labeled, not a rename suggestion
4. **Lower confidence score** — derivative matches cap at 40% confidence regardless of fingerprint quality
5. **Require explicit user review** — no auto-apply, no batch-apply for derivative-flagged tracks
6. **Artist field from fingerprint is reference only** — the edit's artist may differ from the original's artist

**When file is basically unnamed AND no confident exact-version identification exists:**
1. Use cleaned local title if anything meaningful remains after Tier 1.5 cleaning
2. Otherwise mark as **"Unresolved — needs review"** with any reference matches shown as informational
3. **Never force-rename to the sampled or original song** — "Unknown" is better than wrong
4. User can manually accept a reference match if they recognize it — but Cadence never assumes

**Tier 3 — Batch enrichment (new capability needed):**
- Scan library for tracks flagged by Health (missing tags)
- Queue for Tier 1 or Tier 2 identification
- Process in background with progress
- Present all suggestions in review UI before any writes

### Persistence / Caching Strategy

**Core identity principle:** Audio-derived recognition must use **content-based identity** (audio fingerprint / content hash), not file path + mtime. Path/mtime is acceptable only as a fast freshness shortcut to avoid re-fingerprinting unchanged files, never as the durable key for recognition results.

| What | Durable Key | Fast Shortcut | Storage | Invalidation |
|---|---|---|---|---|
| Audio fingerprint | Chromaprint hash (content-derived) | path + mtime (skip re-fingerprint if unchanged) | analysis.db `audio_fingerprints` table | Re-fingerprint only if file content changes |
| AcoustID lookup result | Chromaprint hash | — | analysis.db | Never (fingerprint → MBID is stable) |
| Service search results | canonical_title + canonical_artist + service | — | analysis.db with TTL | 30-day TTL or manual re-check |
| Enrichment suggestions | Chromaprint hash (for fingerprint-identified) or file_path (for tag-identified) | path + mtime | analysis.db `enrichment_suggestions` table | File content changes or user re-runs |
| Applied enrichments | file_path + apply_timestamp | — | analysis.db (audit trail) | Never (immutable log) |

### Safety Requirements

1. **Never auto-write** — all suggestions shown as diff with per-field toggles
2. **Confidence visible** — each suggested value shows confidence % and source provider
3. **Provider visible** — user sees "Spotify says X, Apple Music says Y"
4. **Preview before apply** — same pattern as Health duplicate review
5. **Undo mindset** — backup audio file tags before writing (lofty can read-then-write)
6. **Persist suggestions separately from applied changes** — user can review suggestions later without re-querying
7. **Rate limit awareness** — don't hammer APIs; queue and throttle batch enrichment
8. **Never misidentify derivatives as originals** — DJ libraries contain edits, remixes, mashups, bootlegs, re-drums, VIPs, intros/outros, extended mixes, club mixes, radio edits, instrumentals, acapellas, flips, reworks, and dubs. These are all DISTINCT track identities. Fingerprint/store matches against the original must be shown as "possible original/reference" not "identified as". Derivative matches cap at 40% confidence. Never force-rename. This is the highest-trust rule in the enrichment pipeline — getting this wrong means Cadence doesn't understand DJ music.
9. **Title cleaning preserves musical identity** — strip numbering junk but never strip version markers (edit, remix, bootleg, VIP, intro/outro, extended mix, club mix, radio edit, instrumental, acapella, re-drum, flip, rework, dub, mashup, or any parenthesized/bracketed variant). "Strobe (DJ Edit)" stays as-is after cleaning; only "03 - " prefix is removed.
10. **Publishing enriched metadata to source DBs is safety-critical:**
   - Preview-first: show exactly what will change in rb DB / Serato DB / audio file before any write
   - Explicit apply: user must confirm each target (file tags, rb DB, sr DB) individually
   - Source-aware: show which database(s) will be modified and what the current value is in each
   - Undo/rollback-minded: backup before write, log what was changed, provide restore path
   - Never silent: every write to a source DB must produce visible confirmation or error — no fire-and-forget

### Implementation Note: Derivative Detection Order

Derivative detection **must run before** any high-confidence auto-suggestion is surfaced to the user. The pipeline order is:

1. **Title clean** (Tier 1.5) — strip junk, preserve version markers
2. **Derivative check** — scan both the cleaned title AND the raw filename for protected version markers; compare duration against fingerprint match AND provider match when both are available
3. **Confidence gate** — if derivative flag is set, cap confidence at 40% and block auto-apply regardless of match quality
4. **Surface suggestion** — only after derivative check has run

This prevents a race condition where a high-confidence fingerprint match is shown as "identified" before the derivative check has a chance to downgrade it. The version marker regex must match against both `cleaned_title` and `raw_filename` because cleaning may normalize casing or punctuation that the raw filename preserves (e.g. raw `"03_strobe_DJED.mp3"` might clean to `"Strobe Djed"` but the raw `DJED` is a stronger signal for "DJ Edit" than the cleaned form).

Duration comparison should use both sources when available:
- **Fingerprint match duration** — from AcoustID/MusicBrainz recording metadata
- **Provider match duration** — from Spotify/Apple Music/etc. track metadata
- Flag as derivative if local duration differs from **either** by >15% or >30s

### Release 1 Classification: **A — Must Ship**

**Rationale:** Cadence's core requirement is that missing/wrong metadata can be recovered from the audio itself. Without audio-based identification, the feature does not meet the product requirement — text-based search alone cannot help when title and artist are empty or wrong. Audio fingerprinting is the backbone that makes this real, not a nice-to-have enhancement. However, fingerprint/store results are candidate suggestions, not naming truth — especially for DJ derivative versions where the match may identify only the original/sampled track.

### Release 1 Must-Ship Slice

1. **Audio fingerprinting / identification** — add chromaprint (via `rusty-chromaprint` or FFI to `fpcalc`), generate fingerprint from decoded audio (`symphonia` already available), look up AcoustID → MusicBrainz recording ID. This is the critical unlock: identify tracks even when tags are empty/wrong.
2. **Bridge Health "Missing Tags" → StoresPanel enrichment** — pre-fill title/artist from the selected track (or from fingerprint identification if tags are empty), open the analyze flow. Tiny UI wire (~15 lines) once fingerprint path exists.
3. **Provider trust weighting** — multiply confidence by provider weight in the existing scoring logic. Small backend change (~20 lines in `/api/metadata/analyze`).
4. **Publish enriched tags to source DBs safely** — after apply, also call `publish_tags_to_serato` and/or `publish_tags_to_rekordbox`. Must follow the safety-critical publishing rules above. Wire existing functions with preview/confirm flow (~50 lines in StoresPanel).
5. **Enrichment caching/persistence** — store fingerprints + suggestions in analysis.db keyed by content hash. Survive relaunch. (~70 lines Rust + ~20 lines TS).

### Release 1.1 Slice (post-launch)

6. **Batch enrichment** — scan all Health-flagged tracks, queue for Tier 1 or Tier 2 identification, review UI
7. **Beatport / Beatsource API integration** — highest-trust DJ metadata source
8. **More advanced provider expansion** — additional services, richer field coverage

### Files/Modules Involved

| Component | File | Status |
|---|---|---|
| Store search UI | `src/panels/StoresPanel.tsx` | Working — extend |
| Metadata analyze API | `website/src/app/api/metadata/analyze/route.ts` | Working — add trust weights |
| Tag write (file) | `src-tauri/src/lib.rs` (`batch_write_tags`) | Working |
| Tag write (Serato DB) | `src-tauri/src/lib.rs` (`publish_tags_to_serato`) | Working — wire from enrichment |
| Tag write (rb DB) | `src-tauri/src/lib.rs` (`publish_tags_to_rekordbox`) | Working — wire from enrichment |
| Health bridge | `src/panels/HealthPanel.tsx` | Add navigation + pre-fill |
| Enrichment cache | `src-tauri/src/lib.rs` | New — extend analysis.db |
| Audio fingerprint | `src-tauri/src/lib.rs` | New — needs chromaprint dep |
| AcoustID lookup | `website/src/app/api/metadata/` or Rust | New |

### Updated Build Order (extends Phase C)

Insert after existing Phase C item 12:

**Phase C.5 — Metadata Recovery & Enrichment (R1 must-ship)**
13. Chromaprint audio fingerprint generation (Rust: `rusty-chromaprint` or `fpcalc` FFI, decode via existing `symphonia`)
14. AcoustID → MusicBrainz lookup for fingerprint-identified tracks (new API route or Rust HTTP client)
15. Health "Missing Tags" → StoresPanel bridge (pre-fill from tags or fingerprint result)
16. Provider trust weighting in analyze API
17. Publish enriched tags to rb DB + Serato DB safely (preview-first, explicit apply, source-aware)
18. Enrichment caching/persistence in analysis.db (content-hash keyed)

**Phase G — Metadata Enrichment Advanced (R1.1)**
27. Batch enrichment scan + review UI
28. Beatport / Beatsource API integration
29. More advanced provider expansion
