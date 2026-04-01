# QA Status

**Agent:** qa
**Status:** WAIT
**Last active:** 2026-04-01
**Task:** S10 F5 Default Scan Roots Verification

---

## S10: F5 Default Scan Roots Verification (2026-04-01)

### Verdict: PASS — all 4 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npx vite build` | **PASS** | built in 897ms |
| Defaults when scanSearchRoots empty | **PASS** | L911-918: falls back to computed defaults |
| Defaults include Music, Downloads, /Volumes | **PASS** | L915-917: `${homeDir}/Music`, `${homeDir}/Downloads`, `/Volumes`; fallback `/Users`, `/Volumes` |
| User-configured roots take precedence | **PASS** | L908-909: `prefs.scanSearchRoots` checked first, used if non-empty array |

### Risks

- Home dir inference depends on track path matching `/Users/<name>/...` pattern. Non-standard paths (e.g. external volumes as primary library) fall back to `/Users` + `/Volumes` — reasonable but broader scan.

### Deferred Checks

- Runtime verification of scan-for-file with real missing files (manual M5)

---

## S9: B8 Path Normalization Verification (2026-04-01)

### Verdict: PASS — all 4 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `cargo check` | **PASS** | 28 warnings, 0 errors |
| `cargo test` | **PASS** | 56 passed, 0 failed |
| serato.rs count_serato_plays normalizes before insert | **PASS** | L223-225: `normalize_path(&fp)` before `counts.entry(normalized)` |
| lib.rs health scan normalizes before .get() | **PASS** | L1148-1149: `normalize_path(&t.file_path)` then `serato_play_counts.get(&norm)` |
| lib.rs top tracks builds normalized lookup | **PASS** | L364-365: `norm_to_raw` map built with `normalize_path(k)`, L367-371: play_counts matched via normalized keys |

### Risks

- None new. All three sites now use consistent normalization — play counts should match correctly regardless of path casing/slashes.

### Deferred Checks

- Runtime verification with Serato library containing mixed-case paths (manual)

---

## S8: B7 Serato date_added Fix Verification (2026-04-01)

### Verdict: PASS

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `cargo check` | **PASS** | 28 warnings, 0 errors |
| `cargo test` | **PASS** | 56 passed, 0 failed |
| `None => false` for date_added | **PASS** | lib.rs L1572: `None => false` with comment "Exclude tracks with unknown dates — can't determine staleness" |

### Risks

- None new. Fix is correct — tracks without a date_added cannot be evaluated for staleness and are now excluded instead of defaulting into the stale list.

### Deferred Checks

- Runtime verification with Serato library containing tracks without date_added (manual)

---

## S7: F4 Stale Tracks Rename + Disclaimer Verification (2026-04-01)

### Verdict: CONDITIONAL PASS — 1 missed rename site

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npx vite build` | **PASS** | built in 936ms |
| No remaining "Stale Tracks" in src/ | **FAIL** | `src/lib/tooltips.ts:111` still reads `title: "Stale Tracks"` |
| Disclaimer div exists for orphans drilldown | **PASS** | HealthPanel.tsx L1293-1296: disclaimer with correct text present |
| Rename applied everywhere else | **PASS** | "Unplayed in Software" confirmed in AppShell, Commander, HelpPanel, Onboarding, HealthPanel, LibraryHealth (7+ files) |

### Action Required

Frontend must update `src/lib/tooltips.ts:111` — change `"Stale Tracks"` to `"Unplayed in Software"` and update the body text to mention software plays / CDJ caveat.

### Risks

- Tooltip is user-visible during onboarding flow — inconsistent naming could confuse new users

### Deferred Checks

- Runtime visual verification of disclaimer rendering (manual)
- Tooltip rendering during onboarding (manual)

### Likely Next Lane

- Frontend fixes tooltips.ts, then commit F4
- Backend: Serato date_added handling fix

---

## S6: B5 Low Quality Replace Write Safety Verification (2026-04-01)

### Verdict: PASS — all 3 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `cargo check` | **PASS** | 28 warnings, 0 errors |
| `cargo test` | **PASS** | 56 passed, 0 failed (19.95s) |
| backup_rekordbox propagates with ? | **PASS** | L358-359: `.map_err()?` — hard abort on failure |
| backup_serato propagates with ? | **PASS** | L360-361: `.map_err()?` — hard abort on failure |
| RB UPDATE in BEGIN/COMMIT/ROLLBACK | **PASS** | BEGIN L386, COMMIT L392, ROLLBACK L396 |

### Risks

- None new from B5. Total write-safety bugs fixed: 10 across 5 files, all verified.

### Deferred Checks

- Runtime verification of replace_audio_file with real track swap (manual)
- Serato path update post-replace (update_serato_paths uses atomic-rename internally)

### Likely Next Lane

- Commit B5 fix
- Re-evaluate roadmap for next highest-value lane

---

## S5: F3 Health Drilldown UX Fix Verification (2026-04-01)

### Verdict: PASS — all 3 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npx vite build` | **PASS** | built in 925ms |
| Retry path calls get_missing_files_with_groups | **PASS** | L1419-1421: invokes correct command, `.then()` sets `folderGroups` from `r.folder_groups` and returns `r.tracks` |
| Initial load path consistent | **PASS** | L1144-1146: same pattern as retry — both paths populate folderGroups |

### Risks

- None new from F3

### Deferred Checks

- Runtime verification of retry button with real missing files (manual M4/M5)
- Folder group rendering after retry (visual confirmation needed)

### Likely Next Lane

- Commit F3 fix
- Re-evaluate roadmap for next highest-value lane

---

## S4: B3 Duplicate + Consolidation Write Safety Verification (2026-04-01)

### Verdict: PASS — all 4 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `cargo check` | **PASS** | 28 warnings, 0 errors |
| `cargo test` | **PASS** | 56 passed, 0 failed (19.84s) |
| duplicate_commands.rs: backup abort | **PASS** | L232-238: `backup_rekordbox` failure → error pushed + `return Ok(result)` — no writes proceed |
| lib.rs consolidation: snapshot backup propagates | **PASS** | L4929-4930: `backup_cadence_snapshot(...).map_err()?` — hard abort, no `.ok()` swallowing |
| lib.rs consolidation: Serato backup propagates | **PASS** | L4933-4934: `backup_serato(&home).map_err()?` — hard abort, no `let _` swallowing |

### Additional Observation

- lib.rs L4967-4971: A secondary `backup_rekordbox` for post-move DB path updates uses push-error-and-skip pattern. This is **acceptable** — the safety-critical snapshot backup (L4929) already succeeded before any file moves. This is a best-effort DB update, not a primary safety gate.

### Risks

- None new from B3. Pre-existing risks unchanged:
  - File tag writes (lofty) have no pre-write audio file backup (MEDIUM, separate lane)
  - WaveformOverview offscreenRef anti-pattern (LOW, pre-existing)
  - 13 manual native validation items (M1-M13) still require human

### Deferred Checks

- Runtime verification of duplicate batch remove with real library (manual M7)
- Runtime verification of file consolidation with real files (manual M11)

### Likely Next Lane

- Commit checkpoint: all write-safety fixes (B1+B2+B3) in one clean commit
- Then re-evaluate full roadmap for next highest-value lane

---

## S3: B2 Sync Conflict Write Safety Verification (2026-04-01)

### Verdict: PASS — all 4 checks confirmed

### Evidence

| Check | Result | Detail |
|-------|--------|--------|
| `cargo check` | **PASS** | 28 warnings, 0 errors |
| `cargo test` | **PASS** | 56 passed, 0 failed (19.83s) |
| "both" target: RB transaction + Serato gate | **PASS** | BEGIN at L191, COMMIT only if Serato succeeds (L213-214), ROLLBACK on Serato fail (L217) |
| "rekordbox" target: BEGIN/COMMIT/ROLLBACK | **PASS** | BEGIN at L229, ROLLBACK on write fail (L231), COMMIT on success (L234) |
| "serato" target: delegated to publish_tags_to_serato_inner | **PASS** | Handles own atomic-rename backup internally |
| Unsupported field early return | **PASS** | `_ =>` match arm at L162-168 returns `ok:false` before any write path |
| backup_rekordbox abort-on-failure | **PASS** | `.map_err()?` at L177 (both) and L223 (rb-only) — hard abort |
| Cache clearing post-write | **PASS** | L253-254: both RB and health caches cleared regardless of outcome |

### Risks

- **Serato write is atomic-rename, not transactional** — acceptable for binary format, but if the process is killed mid-rename the .crate file could be lost. LOW probability, OS-level risk.
- **File tag writes (lofty) have no pre-write audio file backup** — separate concern from DB writes, pre-existing. If lofty corrupts a file mid-write, no recovery. MEDIUM risk, separate fix lane.
- **duplicate_commands.rs** may have the same backup-continue-on-failure pattern that was fixed in enrichment_commands.rs. Not yet audited. Tracked as B3.

### Deferred Checks

- Runtime verification of sync conflict resolve with real RB+Serato library (manual M8)
- Verify error toast surfaces correctly in frontend when ROLLBACK fires

### Likely Next Lane

- Backend B3: audit duplicate_commands.rs write paths
- Then QA verification of B3

---

## S2: Waveform Fix Verification (2026-04-01)

### Verdict: PASS

### Evidence

| Check | Result |
|-------|--------|
| `cargo check` (src-tauri) | **PASS** — 28 warnings, 0 errors |
| `npx tsc --noEmit` | **PASS** — 0 errors |
| `npx vite build` | **PASS** — built in 932ms |
| offscreenRef → useState conversion | **PASS** — line 106: `useState<HTMLCanvasElement \| null>(null)` |
| setOffscreenCanvas triggers re-render | **PASS** — line 207: `setOffscreenCanvas(offscreen)` inside pre-render effect |
| Blit effect dep array includes offscreenCanvas | **PASS** — line 279: `[data, zoom, seed, canvasSize, offscreenCanvas]` |
| Pre-render effect deps correct | **PASS** — line 210: `[data, canvasSize.h]` — offscreenCanvas is output, not input |
| Race condition eliminated | **PASS** — state update → re-render → blit effect fires → waveform draws |

### Risks

- **WaveformOverview still uses offscreenRef (ref, not state)** — line 326. Has a workaround at line 451 using `offscreenRef.current` in a dep array (React anti-pattern). Works in practice because the pre-render is synchronous within the same render cycle. Pre-existing, not a regression from this fix. LOW risk — note for future cleanup.

### Deferred Checks

- Runtime visual verification: requires launching `npx tauri dev` with a real track loaded (manual M3)
- Playback + waveform scroll sync under 60fps blit loop (manual M2 + M3)

### Likely Next Lane

- Backend B2: backup_serato + both-target atomicity fix
- Then QA S1: static verification of B2

---

## Build Verification

| Check | Result | Detail |
|-------|--------|--------|
| `cargo test` | **PASS** | 56 passed, 0 failed, 28 warnings |
| `npx tsc --noEmit` | **PASS** | 0 errors |
| `npx vite build` | **PASS** | built in 915ms |
| `cargo build` (dev) | **PASS** | compiles in 0.61s (incremental) |

---

## Q1: Runtime Truth Baseline

### What was verified — native app observation (visual, non-interactive)

These items were confirmed by launching the real Tauri app (`npx tauri dev`) and observing the native window. No simulated backend; real Rust binary running.

| Area | Verdict | Evidence |
|------|---------|----------|
| App launch | **PASS** | Native binary starts without crash, splash screen renders |
| Splash → main UI transition | **PASS** | "Let's Go" dismisses splash, main shell loads |
| Library detection | **PASS** | Health Overview shows "21,880 tracks across 2 libraries" — real rekordbox + Serato DBs read |
| Library table rendering | **PASS** | All Tracks view populated with real track rows, columns visible |
| Health Overview panel | **PASS** | Health ring, correct track count, 6 category cards, "Analyze Library" button all render |
| Sidebar navigation | **PASS** | All sections visible and navigable via Commander: Health (6 categories), Library, Set Builder, Practice, Tools (5 items), Community |
| Commander palette | **PASS** | Cmd+K opens fuzzy search, typed queries navigate correctly |
| Version display | **PASS** | Footer shows "Cadence v0.9.3" |

### What was verified — static code analysis

These items were verified by reading the source code, inspecting function signatures, checking test assertions, and tracing call paths. They confirm implementation exists and is structurally sound, but do NOT prove runtime behavior.

| Area | Verdict | Evidence |
|------|---------|----------|
| Serato conflict writes implemented | **PASS** | `resolve_sync_conflict_inner` routes all 5 fields through `publish_tags_to_serato_inner` — no stub |
| RB backup before RB writes (sync) | **PASS** | `backup_rekordbox(&home).map_err()?` with hard abort at sync_commands.rs:145 |
| Round-trip tests (Serato binary) | **PASS** | 6 tests: title, artist, BPM+genre, key, Unicode, no-match — all parse rewritten binary bytes and assert exact subtag values |
| Frontend resolve buttons (all fields) | **PASS** | HealthPanel.tsx:488 — `canResolve` includes title, bpm, artist, key, genre |
| Serato backup before Serato writes | **FAIL** | `backup_serato` exists (backup.rs:80) and is used in health_commands.rs:361, but NOT called in `resolve_sync_conflict_inner` before Serato writes |
| "both" target write atomicity | **FAIL** | RB writes first, then Serato. If Serato fails, RB write is already committed. No rollback. |

### What was verified — Playwright (supplementary only)

Playwright connected to the Vite dev server at localhost:1420 in a browser. **This does NOT prove native app behavior** — Tauri commands are unavailable in the browser, so all backend-dependent features fail silently. These results only confirm that frontend component trees render their structure.

| Area | Observation | Limitation |
|------|-------------|------------|
| Full a11y tree renders | All nav items, buttons, banners present | No Tauri backend — zero data flows |
| Splash screen interactive | "Let's Go" button clickable | Transition depends on Tauri window API |
| Panel structure exists | 15+ panel nav items in sidebar tree | Panels are empty shells without backend |

---

## Manual Native Validation Required

The following items **cannot be verified by any available automated tool**. They require a human operating the native Tauri app with a real library loaded. Each item lists exactly what to do and what to look for.

### M1: Health Scan

**What to do:** Click "Analyze Library" on the Health Overview panel.
**What to look for:**
- Progress ring animates through 6 phases
- All 6 category cards populate with counts (not all zero, not error)
- Scan completes without crash or frozen UI
- Time to complete (expected: 5–30s for ~22K tracks)

### M2: Audio Playback

**What to do:** Click any track in All Tracks, press Space or click play.
**What to look for:**
- Audio plays through speakers/headphones
- Playhead moves in real time
- Works across MP3, FLAC, AAC (try one of each if available)
- No console error toast on play

### M3: Waveform Render

**What to do:** Select a track with known audio. Observe waveform panel.
**What to look for:**
- Waveform draws (not blank/black)
- Multi-band colors visible (blue/green/orange frequency separation)
- Zoom works (scroll/pinch)
- Overview strip appears at zoom >1x
- Cue points render as colored markers (if track has cue data)

### M4: Health Drilldowns (6 categories)

**What to do:** After scan completes, click each category in sidebar: Missing Files, Duplicates, Low Quality, Missing Tags, Stale Tracks, Sync Conflicts.
**What to look for per drilldown:**
- Track list renders (not empty, not error)
- Virtual scroll works (smooth scrolling through 100+ items)
- Sort column headers are clickable and reorder
- Source filter chips work (rekordbox / Serato)

### M5: Missing Files — Relocate

**What to do:** In Missing Files drilldown, select a track, click relocate.
**What to look for:**
- File picker opens
- After selecting valid path, track path updates
- Undo appears (context menu or button)
- Original path is recoverable

### M6: Missing Tags — Enrichment Entry

**What to do:** In Missing Tags drilldown, click enrichment button on a track.
**What to look for:**
- BatchEnrichUI state machine opens (not blank)
- Provider results appear (MusicBrainz/AcoustID) or clear error message
- If auth required, error message says what's needed (not silent fail)

### M7: Duplicates — Cluster Review

**What to do:** In Duplicates drilldown, click a cluster in sidebar.
**What to look for:**
- Cluster sidebar renders with track groups
- Per-copy info shows (bitrate, path, library badges)
- Keep radio buttons work
- "Auto Clean" button present

### M8: Sync Conflicts — Resolve

**What to do:** In Sync Conflicts, find a conflict, click an RB or SR value button.
**What to look for:**
- Resolve button appears for ALL fields (title, artist, BPM, key, genre) — not just title/BPM
- Click writes without error toast
- After resolve, conflict disappears from list

### M9: Low Quality — Actions

**What to do:** In Low Quality drilldown, select a track.
**What to look for:**
- Bitrate info shown
- Flag button works
- "Find HQ" / store navigation button present
- Remove with 2-step confirm works

### M10: Inline Tag Edit

**What to do:** In All Tracks, double-click a cell (title, artist, genre, etc.).
**What to look for:**
- Inline editor opens in the cell
- After editing + Enter, value persists
- Change writes to file tags + RB DB (verify by re-scanning or checking file)

### M11: Organize / Consolidate Entry

**What to do:** Navigate to Organize panel, configure a consolidation, click preview.
**What to look for:**
- Dry-run preview shows file move plan
- Confirmation dialog appears before execution
- Source/destination paths make sense

### M12: Export Entry

**What to do:** Navigate to USB Export panel.
**What to look for:**
- Panel renders (not stub/placeholder)
- If USB drive connected, it's detected
- Export options visible

### M13: Batch Actions

**What to do:** In any Health drilldown, Shift+click or Cmd+click to multi-select, then use batch toolbar.
**What to look for:**
- Multi-select highlights rows
- Batch toolbar appears with action buttons
- At least one batch action (flag, remove, resolve) executes without error

---

## Summary

| Category | Count | Status |
|----------|-------|--------|
| Build/compile checks | 4 | All PASS |
| Native app observation (visual) | 8 | All PASS |
| Static code verification | 6 | 4 PASS, 2 FAIL |
| Manual native validation needed | 13 | All pending — requires human |

**Confirmed true:**
- App compiles, launches, renders, and loads 21,880 real tracks
- Serato write path is implemented with genuine round-trip tests
- All frontend panels exist in the navigation structure

**Confirmed broken (static):**
1. Missing `backup_serato` before Serato writes in sync conflict resolution (HIGH)
2. No atomicity on "both" target writes — split truth risk (MEDIUM)

**Unknown until manual validation:**
- Whether health scan, playback, waveform, drilldowns, write paths, batch actions, enrichment, consolidation, and export actually work at runtime with real data

**Trust level: 2 out of 7** — Implemented and renders, but zero runtime validation of any workflow that touches data.
