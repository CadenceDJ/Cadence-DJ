# Cadence v0.9.3 — tmux Migration Handoff

**Date:** 2026-03-31
**Repo:** /Users/nadim/Projects/Cadence-Rust
**HEAD:** a1160dc
**Previous session HEAD:** 6943ee2

---

## 1. Current Session Recap

### Commits (3)

```
a1160dc Perf: pre-render waveform overview energy bars, 60fps playhead overlay
ab27991 Add batch analysis progress bar with live track-by-track feedback
219b2a6 v0.9.3: Fix audio playback + 60fps waveform scrolling
```

### Files Changed (13)

```
package.json                        |   2 +-   (version bump)
src-tauri/Cargo.lock                |   2 +-   (version bump)
src-tauri/Cargo.toml                |   2 +-   (version bump)
src-tauri/tauri.conf.json           |   2 +-   (version bump)
src/components/WaveformRenderer.tsx  | 176 ++   (60fps rAF blit loop, overview pre-render)
src/lib/AudioPreviewManager.ts      |  24 +-   (convertFileSrc → blob URL)
src/lib/loadAudioBlob.ts            |  23 new  (shared Rust→blob utility)
src/panels/HealthPanel.css          |  23 ++   (analysis progress bar styles)
src/panels/HealthPanel.tsx          |  28 +-   (batch analysis progress listener)
src/panels/LibraryPanel.tsx         |   6 +-   (progressRef wiring)
src/panels/PracticePanel.tsx        |  12 +-   (convertFileSrc → blob URL)
src/panels/PrepPanel.tsx            |  10 +-   (convertFileSrc → blob URL)
```

### Verification

- TypeScript: 0 errors
- Vite build: 930ms, clean
- Rust cargo check: 0 errors, 28 warnings (all pre-existing — unused analyzer types, macro-sourced)
- Rust tests: 56 passed, 0 failed

### What Actually Improved

1. **PracticePanel and PrepPanel audio was completely broken** — used `convertFileSrc` which doesn't work for audio in Tauri 2. Now uses blob URL approach matching LibraryPanel's working pattern.
2. **AudioPreviewManager was broken** — same `convertFileSrc` issue. Fixed but hover trigger remains intentionally disabled.
3. **Waveform viewport scrolled at 10fps during playback** — React state updates throttled the canvas blit. Now has a dedicated `requestAnimationFrame` loop reading a `progressRef` at 60fps.
4. **WaveformOverview re-rendered full energy bars on every tick** — now pre-renders to offscreen canvas and only composites the playhead overlay during playback.
5. **Batch analysis had no progress feedback** — just a toast "Analyzing X tracks..." and then silence until done. Now has a live progress bar with track-by-track updates.
6. **Version in tauri.conf.json/package.json/Cargo.toml was 0.9.2** — bumped to 0.9.3 to match changelog.

---

## 2. Honest Product Maturity Assessment

### Maturity Model

| Level | Meaning |
|-------|---------|
| 7 | Truly complete — validated, polished, trustworthy, runtime-tested, premium |
| 6 | Runtime validation still required |
| 5 | UX/polish gaps remain |
| 4 | Trust/risk gaps remain |
| 3 | Partially complete |
| 2 | Functional but under-validated |
| 1 | Implemented |

### Assessment

| Area | Level | Honest Notes |
|------|-------|-------------|
| **Library table** | 5 | Implemented: arrow nav, inline edit, column resize/reorder, drag, multi-select, search, sort, virtual scroll. UX gaps: 3,229-line god component is fragile. No runtime validation of inline edit saving to all three targets (file/rb/serato). Column reorder persistence not validated. |
| **Health / Missing Files** | 4 | Implemented: detect, batch remove refs, batch relocate with preview, scan-for-file disk search, folder group detection. Trust gaps: relocate writes to rb/serato DBs — no runtime validation that relocated paths actually resolve in rekordbox/Serato apps. "Undo relocate" UI referenced in changelog but not verified as functional. |
| **Health / Duplicates** | 4 | Implemented: content + path matching, cluster review, auto-clean modes (conservative/balanced/aggressive), backup before apply, trash-to-bin. Trust gaps: no runtime validation that rekordbox XML removal import actually works in rekordbox. Serato binary rewrite path (`rewrite_serato_tags`) has limited test coverage. |
| **Health / Low Quality** | 2 | Implemented: bitrate threshold filter, dismiss/flag, batch remove refs. Under-validated: no "upgrade" or "replace with HQ" workflow exists. A DJ seeing low-quality tracks has no path forward except manual replacement. The "Review" action just shows the list. |
| **Health / Missing Tags** | 4 | Implemented: detect missing fields, batch enrichment via API with confidence scoring, diff review, per-field toggle, "Search in Music Stores" fallback, batch BPM/Key analysis. Trust gaps: enrichment requires auth + API access — if API is down or auth expires, the user hits a wall with unclear error handling. cleanedTitle heuristics from filenames not validated against real DJ file naming conventions. No runtime test of the full flow: select tracks → enrich → review diff → apply → verify tags written correctly. |
| **Health / Stale Tracks** | 2 | Implemented: never-played + 30-day filter, dismiss, batch remove. Under-validated: play_count data comes from rekordbox/Serato DBs — accuracy depends on how well those DBs track plays. date_added parsing assumes consistent format. No runtime validation. |
| **Health / Sync Conflicts** | 4 | Implemented: per-field inline pick-a-side UI, batch resolve, writes to both rb and serato. Trust gaps: `resolve_sync_field_rb` directly writes to rekordbox master.db including FK-backed fields (artist → djmdArtist, key → djmdKey). If the lookup table doesn't have the value, behavior is uncertain. Serato-side write is binary tag rewriting — limited test coverage. No confirmation that resolved conflicts actually appear correct when opening rekordbox/Serato. |
| **Organize / File Consolidator** | 3 | Partially complete: has move preview, conflict resolution options, progress events. But no runtime validation. Moving files and updating DB refs is one of the most dangerous operations. Unknown: does it handle symlinks, network drives, case-sensitive paths, spaces in filenames? |
| **Prep / Set Builder** | 3 | Partially complete: drag reorder, 10s audio preview (now fixed via blob URL), live compatibility recalc. Energy arc TODO in Rust (empty vec). "Find Similar Tracks" and "Smart Cue Generation" implemented but not validated. |
| **Practice Mode** | 2 | Audio was broken until this session (convertFileSrc). Now fixed via blob URL. Not runtime-tested post-fix. Dual-deck with crossfader implemented but: no waveform display in Practice, no beat sync, transition suggestions are basic text only. |
| **Stores / Enrichment** | 4 | Implemented: multi-provider OAuth (Spotify, SoundCloud, Tidal, Apple Music, Beatport), search results with artwork, diff review, batch enrichment, confidence scoring. Trust gaps: provider connection status not runtime-validated. Auth token refresh/expiry handling not stress-tested. Beatport login is username/password (not OAuth). API base URL is hardcoded — no fallback if API is unreachable. |
| **Backups** | 2 | Implemented: local backup, iCloud Drive sync, R2 cloud backup with quota/auto-purge, restore functionality. Under-validated: iCloud sync is "best-effort mirror" — no verification that files actually sync. R2 upload/download not runtime-tested recently. Restore from backup not validated end-to-end. |
| **Sync Panel** | 3 | Partially complete: bidirectional sync with preview, progress events, backup before sync. But: the core operation (adding tracks from one DB to another) involves writing to rekordbox master.db and Serato _Serato_ folder — both are complex. Playlist sync is particularly risky. No runtime validation. |
| **Export** | 3 | Partially complete: playlist selection, folder structure options, progress, destination validation. But: the rekordbox-compatible XML generation is the critical piece — no validation that exported USBs actually work in CDJs/XDJs. Size estimate is `trackCount * 8 MB` which is a rough heuristic. |
| **Insights** | 1 | Implemented: track count, avg BPM, genre/BPM/key distributions, decade breakdown, quality stats. Basic analytics dashboard. Not validated against real library data. Completeness metrics (BPM/key/genre fill rates) depend on accurate tag reading. |
| **Community** | 1 | Implemented: card-based UI, set sharing, 3-tier privacy, profile editor. But: no backend/API validation. Likely non-functional without a running community server. Pure frontend implementation. |
| **Waveform / Playback** | 5 | Strong: V3 engine (10K FFT, source-atop compositing, brand colors, offscreen pre-render, retina-aware), waterfall resolution (cache → ANLZ → FFT), hot cue row, overview strip. Now 60fps viewport scrolling. UX gaps: no runtime profiling done — the 60fps claim is architectural, not measured. Waveform during actual audio playback not tested this session. ANLZ reuse quality vs FFT quality not compared side-by-side. |
| **Rekordbox / Serato write integrity** | 4 | Backup before every write (good). But: rekordbox writes go directly to master.db (SQLite), including FK-backed fields via `ensure_rb_lookup_param`. Serato writes use binary tag rewriting (`rewrite_serato_tags`). Neither path has comprehensive integration tests. The biggest risk in the entire app. Tag writes that work in Cadence but produce corrupt data in rekordbox/Serato would destroy user trust instantly. |

---

## 3. Full Remaining-Work List

### Broken

1. **Community panel** — frontend-only, no backend server. Will show empty/error state for any real user.
2. **Hover audio preview** — AudioPreviewManager blob URL fix applied but trigger intentionally disabled. If re-enabled, needs testing.

### Partially Complete

3. **Practice Mode** — audio fixed but no waveform in practice view, no beat sync, transition suggestions are text-only.
4. **Set Builder energy arc** — Rust TODO: `energy_arc_actual: vec![]`. Visual gap in set energy visualization.
5. **Export USB → CDJ validation** — XML generation exists but never tested against real CDJ hardware.
6. **Sync Panel** — bidirectional track+playlist sync written but not runtime-validated against real libraries.
7. **File Consolidator** — move + DB update logic exists but not tested with edge cases (symlinks, network drives, Unicode paths).

### Under-Validated

8. **Inline tag editing → all three targets** — writes to file tags + rekordbox + Serato. No end-to-end validation that edited tags appear correctly in all three.
9. **Enrichment full flow** — select → enrich → review → apply → verify. Not tested as a complete workflow.
10. **Missing Files relocate** — writes new paths to rb/serato DBs. Not validated that rekordbox/Serato apps recognize the relocated paths.
11. **Duplicate cleanup apply** — serato binary rewrite + rekordbox ref removal. Backup exists but undo path not tested.
12. **Stale tracks play_count accuracy** — depends on rb/serato DB data quality.
13. **iCloud backup sync** — "best-effort mirror" claim not validated.
14. **R2 cloud backup** — upload/download/quota not recently tested.
15. **Batch analysis BPM/Key accuracy** — detection runs but confidence thresholds (0.2) and output accuracy not validated against known-correct tracks.

### Trust/Safety Risks

16. **rekordbox master.db direct writes** — the single biggest risk. Any corruption makes Cadence dangerous. FK-backed fields (artist, key, genre) use `ensure_rb_lookup_param` which creates rows in lookup tables if they don't exist. This could pollute the user's rekordbox data.
17. **Serato binary tag rewriting** — `rewrite_serato_tags` modifies `otrk` blocks in Serato's `_Serato_` folder. Binary format parsing errors could corrupt Serato data.
18. **Batch operations without granular undo** — batch remove, batch relocate, batch enrich all have backup-before-write but no granular "undo last 3 tracks" capability.
19. **Sync conflict resolution writes** — resolving a conflict writes the chosen value to the OTHER platform's DB. If the write fails partially, the user could end up with worse data than before.
20. **Auto-analysis disabled but code path exists** — was causing 693% CPU. Currently disabled via UI removal but the Tauri commands are still registered and callable.

### UX/Polish Gaps

21. **LibraryPanel is 3,229 lines** — god component. Works but any change risks regressions.
22. **HealthPanel is 2,845 lines** — same issue.
23. **AppShell is 2,042 lines** — same issue.
24. **Light theme** — implemented but toggle is buried in Settings. No quick-switch.
25. **Camelot wheel positioning** — functional but layout could be smarter (session note).
26. **Empty states** — some panels may not handle zero-data gracefully in all views.
27. **Error states during enrichment** — API errors, auth expiry, network failures — how gracefully do these degrade?
28. **Waveform placeholder** — shows a random pattern before real data loads. Could be more elegant.

### Cleanup/Refactor Debt

29. **28 Rust warnings** — unused analyzer types, unused variables. Harmless but noisy.
30. **106 Tauri commands, ~35 wired to UI** — significant backend surface area never exposed to users.
31. **Changelog entries** — changelog.ts has entries but no automated link to the What's New banner version check logic.

### Deferred Runtime/Manual Validation

32. **Launch the app with `npx tauri dev`** — has not been done this session. All validation was static (tsc, vite build, cargo check, cargo test).
33. **Load a real DJ library** — neither rekordbox nor Serato library loaded and inspected.
34. **Play audio through the deck** — audio fix is architectural, not runtime-verified.
35. **Run a health scan on real data** — health categories not tested with actual library.
36. **Perform enrichment on real tracks** — requires API auth + real tracks.
37. **Export to a real USB and test in rekordbox** — the most important validation for DJ trust.
38. **Open rekordbox/Serato after Cadence writes** — verify written data is clean.

---

## 4. Ranked Roadmap for tmux Agents

### Phase 1: Trust & Safety (Highest Priority)

1. **Runtime launch and smoke test** — `npx tauri dev`, load a real library, verify scan completes
2. **Rekordbox write integrity validation** — edit a tag in Cadence, open rekordbox, verify it shows correctly
3. **Serato write integrity validation** — same for Serato
4. **Missing Files relocate end-to-end** — relocate a track, open rekordbox/Serato, verify path resolves
5. **Sync conflict resolution safety** — resolve a real conflict, verify both DBs are correct after

### Phase 2: Missing Tags Full Workflow

6. **Enrichment end-to-end with real tracks** — select missing-tag tracks → batch enrich → review diffs → apply → verify tags written
7. **Auth token expiry handling** — what happens when the API token expires mid-enrichment?
8. **Batch analysis accuracy** — run BPM/Key detection on known tracks, compare to actual values
9. **cleanedTitle heuristic validation** — test against real DJ filenames (common patterns: "Artist - Title (Remix).mp3", "01 - Track.flac")

### Phase 3: Health Workflow Hardening

10. **Duplicate cleanup → verify in rekordbox/Serato** — apply cleanup, verify refs removed correctly
11. **Low Quality: design an upgrade path** — currently just shows low-bitrate tracks with no action beyond "remove"
12. **Stale Tracks: validate play_count data source** — verify the numbers actually reflect real plays
13. **File Consolidator: edge case testing** — Unicode paths, spaces, symlinks, network drives, permission errors

### Phase 4: Waveform & Playback Professionalism

14. **Runtime waveform profiling** — use chrome-devtools MCP to measure actual FPS during playback
15. **ANLZ vs FFT quality comparison** — load same track, compare waveform quality between sources
16. **Audio playback in PracticePanel** — runtime verify the blob URL fix works
17. **Waveform zoom + seek interaction** — click-to-seek, scroll-to-zoom, verify smooth transitions

### Phase 5: Broader Polish

18. **Export → CDJ validation** — export to USB, test in rekordbox's USB export mode
19. **Community panel** — decide: remove or build real backend
20. **God component decomposition** — LibraryPanel, HealthPanel, AppShell
21. **Rust warning cleanup**
22. **Light theme discoverability**

---

## 5. Agent-Specific Starting Tasks

### Orchestrator

**First task:** Establish the runtime truth baseline.

Launch the app (`cd /Users/nadim/Projects/Cadence-Rust && npx tauri dev`), load a real library, and document:
- Does the scan complete? How long? Any errors?
- Do health counts match expectations?
- Can you select a track and hear audio?
- Does the waveform render and scroll during playback?
- What breaks on first real use?

This is the single most important thing. Everything else is built on assumptions until we see the app running with real data.

### Backend Agent

**First task:** Audit rekordbox/Serato write safety.

Focus on `src-tauri/src/core/tag_commands.rs`, `enrichment_commands.rs`, `health_commands.rs`, and `sync_commands.rs`. For each write path:
1. What exactly gets written to master.db?
2. What happens if the target field doesn't exist in the lookup table?
3. What happens if the write fails mid-operation?
4. Is the backup created BEFORE or AFTER the write attempt?
5. For Serato binary rewriting: what's the failure mode if the otrk block format doesn't match expectations?

Produce a write-safety audit document with risk ratings per operation.

### Frontend Agent

**First task:** Runtime validation of the three highest-risk UI workflows.

1. **Missing Tags → Enrich → Apply:** Select tracks in Health drilldown, trigger enrichment, review diffs, apply. Verify tags appear in the library table. Check error handling when API is unreachable.
2. **Sync Conflicts → Resolve:** Find a real conflict (or create one by editing a tag in rekordbox only). Use the inline pick-a-side UI. Verify the resolution sticks.
3. **Duplicates → Review → Apply:** Find real duplicates, stage them in the bucket, apply cleanup. Verify the tracks are actually removed from the correct sources.

For each: document what works, what fails, what feels wrong, and what a DJ would find confusing.

### QA Agent

**First task:** Build the smoke test checklist.

Create a structured QA checklist covering:
- App launch and library scan
- Each health category (count, drilldown, batch action)
- Audio playback (main deck, practice, prep)
- Waveform rendering (cache, ANLZ, FFT)
- Tag editing (inline, batch)
- Enrichment (single, batch)
- USB export (with a test drive)
- Backup create + restore
- Keyboard shortcuts (all documented shortcuts)
- Error states (no library, no auth, no network)

Each item should have: expected behavior, actual behavior (to be filled), pass/fail, and notes. This checklist becomes the project's acceptance criteria.

---

## 6. Migration Note

### Source of Truth

- **Code:** `/Users/nadim/Projects/Cadence-Rust` at commit `a1160dc`
- **Session state:** This document (`handoff-v093-tmux-migration.md`)
- **Previous session state:** `/Users/nadim/.claude/projects/-Users-nadim/memory/session-cadence-v093-waveform.md`
- **Product vision:** `/Users/nadim/.claude/projects/-Users-nadim/memory/project-cadence-ai-vision.md`
- **Version:** 0.9.3 (in tauri.conf.json, package.json, Cargo.toml, changelog.ts)

### What NOT to Overstate

- "Complete" means "code exists" — NOT "works correctly with real data"
- No runtime testing was done this session or the previous session
- The app has not been launched with `npx tauri dev` during either session
- 106 Tauri commands exist but only ~35 are wired to UI — the rest are untested backend surface
- Enrichment requires a running API server with auth — this has not been verified
- Community panel is frontend-only with no backend
- "56 Rust tests pass" — these are unit tests for BPM detection, fingerprinting, and energy analysis. They do NOT test DB writes, tag editing, enrichment, or any UI-facing command.

### First Baton Pass After Migration

The tmux orchestrator's first action should be:

1. Launch the app and observe what actually works vs what was claimed
2. Load a real rekordbox/Serato library
3. Run a full health scan
4. Try to play a track
5. Document reality vs this handoff's assessment
6. Then — and only then — start prioritizing work based on what's actually broken vs what's actually working

Do not start coding new features until the runtime baseline is established.
