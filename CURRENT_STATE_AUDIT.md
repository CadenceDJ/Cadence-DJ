# Cadence — Current-State Audit (A → Z)

**Date:** 2026-03-03
**Branch:** `main` — 8 dirty files, 0 tsc errors, 0 cargo errors (12 warnings)
**Version:** 0.5.2 (tags: v0.5.2-checkpoint through v0.5.3)

---

## Table of Contents

1. [A — Boot Pipeline & Gating](#a--boot-pipeline--gating)
2. [B — Window Behaviors (macOS)](#b--window-behaviors-macos)
3. [C — Performance](#c--performance)
4. [D — Data Model Integrity](#d--data-model-integrity)
5. [E — Playlists](#e--playlists)
6. [F — Destructive Actions & Undo](#f--destructive-actions--undo)
7. [Safe vs Dangerous Actions Table](#safe-vs-dangerous-actions-table)
8. [Top 10 Next Steps](#top-10-next-steps)
9. [What to Fix Next (3-file chunks)](#what-to-fix-next)

---

## A — Boot Pipeline & Gating

### State Machine

```
Process Start
  │
  ▼
[!ready] ──→ return null (blank screen until localStorage read, ~1 frame)
  │
  ▼
[showSplash=true] ──→ <Splash> (min 2.8s, max 15s, exit anim 600ms)
  │                      Calls preloadAll() which runs 3 parallel invokes:
  │                        detect_libraries, list_library_tracks, list_library_playlists
  │                      Then sequential: get_top_tracks (PERF: should be parallel)
  │
  ▼ handleSplashDone()
[showPermGate=true] ──→ <PermissionsGate> (first run only)
  │                       Exit animations: pgateSpringOut 400ms, pgateFadeOut 600ms
  │
  ▼ handlePermAllow/Skip()
[!onboarded] ──→ <Onboarding> (5 steps, window resized to 75% of current monitor)
  │                 Module guard: _onboardingResized prevents double-resize
  │
  ▼ onComplete()
[onboarded=true] ──→ <AppShell> (maximize on current monitor, 70% restore size)
```

### Module-Level Guards (survive React remounts)

| Guard | Line | Purpose |
|-------|------|---------|
| `_hasBooted` | `App.tsx:20` | Prevents splash/onboarding replay on hide→show cycles |
| `_launchModeApplied` | `App.tsx:23` | Prevents duplicate `applyLaunchWindowMode` calls |
| `_onboardingResized` | `Onboarding.tsx:13` | Prevents 75% resize re-fire on StrictMode double-mount |

### localStorage Keys

| Key | Written At | Read At | Stores |
|-----|-----------|---------|--------|
| `cadence_onboarded` | `App.tsx:306` | `App.tsx:103` | `"1"` — onboarding complete flag |
| `cadence_prefs` | `App.tsx:305` | `App.tsx:105` | JSON `UserPreferences` object |
| `cadence_top_features` | `App.tsx:307` | `App.tsx:108` | JSON `string[]` of selected features |
| `cadence_last_dup_apply` | `HealthPanel.tsx:345` | `HealthPanel.tsx:347` | `LastApplyRecord` for health undo |

### Blank Screen Risks

| Scenario | Where | Duration | Severity |
|----------|-------|----------|----------|
| `!ready` before localStorage read | `App.tsx:308` | ~1 frame | Low — imperceptible |
| localStorage cleared → onboarding replays | `App.tsx:103` | Full flow | Medium — no file-based fallback |
| Crash during onboarding → `_hasBooted` not set | `App.tsx:304` | Next launch replays | Low — data safe |

---

## B — Window Behaviors (macOS)

### Rounded Corners — 4-Layer Clipping Chain

```
html        border-radius: 12px; overflow: hidden;            App.css:18-22
body        border-radius: 12px; overflow: hidden;            App.css:6-16
#root       border-radius: 12px; overflow: hidden;            App.css:25-31
            transform: translateZ(0);  ← KEY: creates containing block
.screen-transition  border-radius: 12px; overflow: hidden;    App.css:34-38
```

**Why `translateZ(0)` matters:** Without it, `position: fixed` children (Splash z:1000, PermissionsGate) would escape `#root`'s overflow clipping. The transform creates a new containing block that traps fixed descendants.

**Per-screen status:**

| Screen | Own border-radius? | Clipped by #root? | Works? |
|--------|-------------------|-------------------|--------|
| Splash | No | Yes (fixed, z:1000) | Yes |
| PermissionsGate | No | Yes (fixed, inset:0) | Yes |
| Onboarding | Yes (inline 12px) | Yes | Yes |
| AppShell | Yes (.shell 12px) | Yes | Yes |

### Cmd+W → Hide (not Quit)

```rust
// lib.rs:3768-3776
if window.label() == "main" {
    window.hide().unwrap();
    api.prevent_close();  // window stays in memory
}
```

### Dock Click → Reopen

```rust
// lib.rs:3780-3789
if !has_visible_windows {
    win.show();
    win.set_focus();
    // NO geometry changes — correct
}
```

### Single Instance

```rust
// lib.rs:3544-3548
win.show(); win.unminimize(); win.set_focus();
// Second launch focuses existing window
```

### Geometry Call Sites (14 total)

| # | File:Line | What | Monitor |
|---|-----------|------|---------|
| 1 | `App.tsx:40` | Center for onboarding | current |
| 2 | `App.tsx:42` | Exit fullscreen | — |
| 3 | `App.tsx:48-53` | 70% restore size | current |
| 4 | `App.tsx:54` | Center | — |
| 5 | `App.tsx:58` | Maximize | — |
| 6 | `Onboarding.tsx:112-129` | 75% resize | current |
| 7 | `lib.rs:2043-2045` | start_window_drag | OS |
| 8 | `lib.rs:2053-2059` | toggle_maximize | — |
| 9 | `lib.rs:2062-2064` | do_maximize | — |
| 10 | `lib.rs:2086-2092` | show_tray_panel | **primary** |
| 11 | `lib.rs:2102-2110` | focus_main_window | — |
| 12 | `lib.rs:3665-3669` | Tray panel setup | **primary** |
| 13 | `lib.rs:3734-3744` | Tray icon click (DUPLICATE of #10) | **primary** |
| 14 | `lib.rs:3788-3791` | Reopen show+focus | — |

**Issue:** Tray panel always positions on **primary** monitor, not where the cursor or main window is.
**Issue:** Tray positioning logic is duplicated at lines 2079-2098 and 3721-3752.

### Missing

- No `ScaleFactorChanged` handler anywhere in lib.rs

---

## C — Performance

### Top 5 Lag Sources (ranked by impact)

#### 1. `key={view}` — Full Panel Remount on Tab Switch
**Files:** `AppShell.tsx:675, 693, 705`

```tsx
<div className="content-bleed" key={view}>   // line 675
  <LibraryPanel ... />
</div>
```

Because `key` changes, React **unmounts and remounts** the entire panel every tab switch. Destroys: scroll position, deck state, selection state, scan progress. This is the single largest UX regression.

#### 2. WaveformBar Not Memoized
**File:** `LibraryPanel.tsx:201-254`

Plain function component rendering 400+ SVG `<rect>` elements. Not wrapped in `React.memo`. Re-renders every time parent state changes even when props are identical.

#### 3. Playlist Tree IIFE Runs Every Render
**File:** `AppShell.tsx:469-518`

Full tree walk + filter + slice computation on every render. Iterates all playlist nodes, tracks closed ancestors, applies visibility. Should be wrapped in `useMemo` with deps `[playlistTree, folderOpen, showAllPlaylists, activeLib]`.

#### 4. Inline Closures Defeat Memoization
**File:** `AppShell.tsx:679, 688`

```tsx
onTrackSelect={() => {}}           // line 679 — new ref every render, dead code
playlistCount={playlists.filter(   // line 688 — filter runs every render
  p => p.kind === "playlist" && ...
).length}
```

#### 5. Sequential `get_top_tracks` After Parallel Preload
**File:** `App.tsx:218-221`

`get_top_tracks` runs **after** the 3 parallel invokes settle, adding latency to splash. Could be included in the `Promise.allSettled` batch.

---

## D — Data Model Integrity

### Canonical Track Interface
**File:** `LibraryPanel.tsx:99-127`

Key fields:
- Required: `title`, `artist`, `bpm`, `key`, `quality`, `seed`
- Source: `source?: "rb" | "sr"` — which library the track came from
- Path: Both `filePath` and `file_path` accepted (redundancy for compatibility)
- Optional metadata: `album`, `genre`, `duration`, `bitrate`, `sampleRate`, `energy`, `rating`, `dateAdded`, `playCount`, `comment`, `label`, `artwork_url`, etc.

### Path Normalization
**Backend:** `normalize_path()` at `lib.rs:1720-1775`
**Frontend:** `normalizePath()` at `src/lib/normalizePath.ts`

Both perform identical steps:
1. Trim whitespace & quotes
2. Strip `file://` URL scheme
3. Percent-decode (`%20` → space)
4. Backslash → forward slash
5. Collapse repeated slashes
6. **Lowercase** (macOS case-insensitive)

Canonical format: `/lowercase/absolute/path/to/file`

### Rekordbox Metadata Source

**Primary:** Rekordbox XML export — parsed by `parse_rekordbox_xml()` at `lib.rs:367`

XML search locations (in order):
1. `~/Music/Cadence/rekordbox_collection.xml`
2. `~/Documents/rekordbox export.xml`
3. `~/Downloads/rekordbox collection.xml`
4. `~/Music/rekordbox/rekordbox.xml`

**Fallback:** `networkAnalyze6.db` at `~/Library/Pioneer/rekordbox/networkAnalyze6.db`
- Limited data: only file paths + timestamps, no metadata
- Filenames used as titles when no XML found

**Note:** `master.db` is encrypted. Cadence does NOT decrypt it directly — uses XML export instead.

---

## E — Playlists

### Data Flow

```
Backend Commands:
  list_library_playlists() → Full playlist tree + membership (lib.rs:1344)
  get_playlist_counts()    → Fast count per platform (lib.rs:1480)
  get_playlist_membership() → Track paths for selected playlist

Frontend State:
  playlistTree: { rekordbox: TreeNode[], serato: TreeNode[] }
  playlistCounts: { rekordbox: number, serato: number }
```

### Count Computation

- **Rekordbox count:** Count `<NODE Type="1">` in XML `<PLAYLISTS>` (excludes ROOT, empty names)
- **Serato count:** Count `.crate` files in `~/Music/_Serato_/Subcrates`
- **Frontend filter:** `SYSTEM_PLAYLIST_NAMES = ["ROOT", "All Tracks", "Playlist", ""]` removed before display

### Why Counts Could Be Wrong

1. XML export may be stale (user added playlists in Rekordbox after export)
2. Serato `.crate` files may include smart crates or system crates not visible in Serato UI
3. Empty playlists may be counted but shown as "0 tracks" in sidebar
4. `playlistCount` prop (`AppShell.tsx:688`) recomputes via `.filter().length` every render — could drift from sidebar count if `playlists` state is stale

### Where Counts Display

- Sidebar playlist section header: count from `playlistCounts` state
- LibraryPanel prop `playlistCount`: filtered count from `playlists` array
- Status bar: shows "Viewing playlist: Name" when a playlist is selected

---

## F — Destructive Actions & Undo

### Complete Inventory

| Action | Command | File:Line | Backup? | Undo? | Confirmation? |
|--------|---------|-----------|---------|-------|---------------|
| Remove Serato track refs | `remove_serato_track_refs` | `LibraryPanel.tsx:741` | Yes (backup_serato) | No | Yes (dialog) |
| Remove Rekordbox track refs | `remove_rekordbox_track_refs` | `LibraryPanel.tsx:743` | Yes (backup_rekordbox) | No | Yes (dialog) |
| Trash audio files | `trash_audio_files` | `LibraryPanel.tsx:782` | Yes (snapshot) | No | Yes (dialog + cross-ref check) |
| Apply Serato health fixes | `remove_serato_track_refs` | `HealthPanel.tsx:560` | Yes | Partial (restore_serato_backup) | Phase-based |
| Export Rekordbox cleanup XML | `export_rekordbox_cleanup_xml` | `HealthPanel.tsx:571` | Yes | Manual re-import only | Phase-based |
| Trash duplicate files | `trash_audio_files` | `HealthPanel.tsx:582` | Yes | No (OS Trash only) | Phase-based |
| Consolidate files | `consolidation_execute` | `OrganizePanel.tsx:143` | Yes (snapshot) | No | Preview required |

### Backup System

```
~/Music/Cadence/Backups/
  serato-2026-03-03-145230/          (full Serato DB copy)
  rekordbox-2026-03-03-145230/       (XML + metadata)
  cadence-backup-2026-03-03-145230.json  (snapshot manifest)
```

- `timestamp_slug()` at `lib.rs:2116` generates backup names
- `backup_serato()` at `lib.rs:2191` — copies Serato DB
- `backup_rekordbox()` at `lib.rs:2221` — copies Rekordbox XML
- `backup_cadence_snapshot()` at `lib.rs:2238` — saves path manifest

### Undo Capability Matrix

| Scope | Serato | Rekordbox | Files |
|-------|--------|-----------|-------|
| Remove refs | `restore_serato_backup` restores DB | Cannot auto-restore encrypted DB | N/A |
| Trash files | N/A | N/A | OS Trash only (manual) |
| Health fixes | `LastApplyRecord` → restore | "Manual re-import required" message | OS Trash (manual) |

### Recommended Undo Stack Design

```
UndoEntry {
  id: string (uuid)
  timestamp: string
  action: "remove_refs" | "trash" | "consolidate" | "health_apply"
  description: string (human-readable)
  serato_backup_dir?: string
  rekordbox_backup_dir?: string
  snapshot_path?: string
  trashed_paths?: string[]
  can_auto_restore: boolean
}

UndoStack (localStorage: "cadence_undo_stack")
  - Max 30 entries (or 30 days)
  - Each entry links to backup artifacts
  - UI: toast after destructive action with "Undo" button (5s window)
  - After 5s: entry moves to History panel (manual restore)
  - Rekordbox: always can_auto_restore=false (show manual instructions)
  - Serato: can_auto_restore=true (call restore_serato_backup)
  - Files: can_auto_restore=false (instruct user to check OS Trash)
```

---

## Safe vs Dangerous Actions Table

### SAFE (read-only, no side effects)

| Action | Command | Notes |
|--------|---------|-------|
| Detect libraries | `detect_libraries` | Scans filesystem, no writes |
| List tracks | `list_library_tracks` | Reads XML/DB, no writes |
| List playlists | `list_library_playlists` | Reads XML/crates, no writes |
| Get top tracks | `get_top_tracks` | Reads metadata, no writes |
| Check cross-refs | `check_cross_references` | Reads both DBs, no writes |
| Playlist membership | `get_playlist_membership` | Reads, no writes |
| Consolidation preview | `consolidation_preview` | Dry run, no file moves |
| Health scan | `start_health_scan` | Analysis only, no writes |
| Load deck track | `load_deck_track` | Reads audio file, no writes |
| Window operations | `start_window_drag`, `toggle_maximize`, etc. | UI only |

### DANGEROUS (modifies libraries or files)

| Action | Command | Confirmation | Backup | Reversible? |
|--------|---------|-------------|--------|-------------|
| Remove Serato refs | `remove_serato_track_refs` | Dialog | Yes | Yes (auto) |
| Remove Rekordbox refs | `remove_rekordbox_track_refs` | Dialog | Yes | No (manual) |
| Trash audio files | `trash_audio_files` | Dialog + cross-ref | Yes | Partial (OS Trash) |
| Export Rekordbox cleanup | `export_rekordbox_cleanup_xml` | Phase review | Yes | No (manual re-import) |
| Consolidate files | `consolidation_execute` | Preview review | Yes | No |
| Publish button | N/A | N/A | N/A | **DEAD — no onClick handler** |

---

## Top 10 Next Steps

Ranked by stability-first (low risk / high impact first):

| # | Task | Risk | Effort | Impact | Files |
|---|------|------|--------|--------|-------|
| 1 | **Remove `key={view}` from content wrappers** — stops full panel remount on tab switch, preserves scroll/deck/selection state | Very low | 5 min | Critical | `AppShell.tsx` |
| 2 | **Wrap WaveformBar in `React.memo`** — prevents 400+ SVG rect re-renders on every parent update | Very low | 2 min | High | `LibraryPanel.tsx` |
| 3 | **Memoize playlist tree IIFE** — wrap in `useMemo` to stop tree walk on every render | Very low | 10 min | Medium | `AppShell.tsx` |
| 4 | **Wire or remove the Publish button** — currently dead UI that misleads users | Low | 15 min | Medium | `AppShell.tsx` |
| 5 | **Extract tray panel positioning helper** — deduplicate identical logic at lib.rs:2079 and 3721 | Very low | 15 min | Low (code quality) | `lib.rs` |
| 6 | **Add undo toast for LibraryPanel delete/trash** — 5s "Undo" toast after destructive actions, backed by existing backup system | Medium | 2 hr | High | `LibraryPanel.tsx`, `lib.rs` |
| 7 | **Move `get_top_tracks` into parallel preload** — include in `Promise.allSettled` batch to reduce splash time | Very low | 5 min | Medium | `App.tsx` |
| 8 | **Add file-based onboarding flag** — write `~/.cadence/onboarded` as fallback for localStorage wipe | Low | 30 min | Medium | `App.tsx`, `lib.rs` |
| 9 | **Consolidate HealthPanel button styles** — reduce 14 button classes to 3 semantic variants | Low | 1 hr | Low (maintainability) | `HealthPanel.tsx`, `HealthPanel.css` |
| 10 | **Memoize inline closures** — stabilize `playlistCount` filter and remove dead `onTrackSelect` | Very low | 10 min | Low | `AppShell.tsx` |

---

## What to Fix Next

### Chunk 1: Kill the Remount Bug (5 min, 1 file)
**File:** `AppShell.tsx`
**What:** Remove `key={view}` from lines 675, 693, 705. The conditional rendering already handles which panel shows — the key is unnecessary and forces full unmount/remount destroying all internal state.
**Why first:** Single highest-impact UX fix. Zero risk — the `isLibraryView ? ... : isHealthView ? ...` ternary already controls which panel renders.

### Chunk 2: Memo Performance Fixes (15 min, 2 files)
**Files:** `LibraryPanel.tsx`, `AppShell.tsx`
**What:**
1. Wrap `WaveformBar` in `React.memo` (LibraryPanel.tsx:201)
2. Wrap playlist tree computation in `useMemo` (AppShell.tsx:469-518)
3. Remove dead `onTrackSelect={() => {}}` prop (AppShell.tsx:679)
4. Memoize `playlistCount` filter (AppShell.tsx:688)
**Why second:** All very-low-risk changes that compound to measurably smoother tab switching and scrolling.

### Chunk 3: Publish Button + Tray Dedup (30 min, 2 files)
**Files:** `AppShell.tsx`, `lib.rs`
**What:**
1. Either wire `onClick` on publish button or remove it entirely (AppShell.tsx:663-667)
2. Extract `fn toggle_tray_panel(app: &AppHandle)` helper and call it from both show_tray_panel command (lib.rs:2079) and tray icon click handler (lib.rs:3721)
**Why third:** Removes dead UI and code duplication — both low-risk structural improvements.

---

## Appendix: Key File Map

| File | Lines | Role |
|------|-------|------|
| `src-tauri/src/lib.rs` | 3,795 | Rust backend — all commands, window lifecycle, backup system |
| `src/App.tsx` | 318 | Boot pipeline state machine |
| `src/App.css` | 202 | Global styles + 4-layer clipping chain |
| `src/AppShell.tsx` | 760 | Main layout — sidebar, toolbar, content routing |
| `src/panels/LibraryPanel.tsx` | 1,147 | Track list, virtual scroll, deck, waveforms |
| `src/panels/HealthPanel.tsx` | 1,333 | Health scanning, duplicate detection, undo |
| `src/Onboarding.tsx` | 781 | 5-step first-run flow |
| `src/Splash.tsx` | 154 | Animated splash with preload |
| `src/PermissionsGate.tsx` | 181 | Disk-access permission prompt |
| `src/lib/normalizePath.ts` | ~50 | Frontend path normalization (mirrors backend) |
| `index.html` | 20 | Mount point + transparent background |
| `src-tauri/tauri.conf.json` | ~70 | Window defaults: 1120x770, min 900x580, no decorations, transparent |

## Appendix: Cargo Warnings (12, all non-blocking)

| Warning | Location | Type |
|---------|----------|------|
| `objc` macro cfg x4 | `lib.rs:3650-3657` | `unexpected_cfgs` (upstream `objc` crate) |
| Unused fields in `RbXmlTrack` x9 | `lib.rs:277-294` | `dead_code` |
| Unused field `TrackInfo.source` | `lib.rs:591` | `dead_code` |
| Unused function `find_python3` | `lib.rs:2527` | `dead_code` |
| Unused variables `i`, `path_len`, `stag` | `lib.rs:3348,3385,3425` | `unused_variables` / `unused_assignments` |
