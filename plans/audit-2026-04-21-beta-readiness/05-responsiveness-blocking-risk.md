# Subagent 5 — Background Work / Responsiveness / Blocking-Risk

**Focus:** Does the app stay usable during long-running work on real DJ libraries (10k-40k tracks)? Is Activity routing actually non-blocking, or just conceptually intended to be?
**Method:** Code-proven only (Tauri no-computer-use). Static analysis.

---

## 1. Tauri-command async verdict (top 10 long-running commands)

| # | Command (file:line) | Signature | Runtime model | Blocking-in-async hazard |
|---|---|---|---|---|
| 1 | `analyze_libraries` (lib.rs:835) | `async fn` | **`spawn_blocking` wraps body** | No — safe. Heavy rb/Serato parse offloaded. |
| 2 | `cross_library_sync_execute` (lib.rs:5528) | `async fn` | Body runs directly on async runtime; does `std::fs::read`, `std::fs::write`, `rusqlite` writes (lib.rs:5536, 5578, 5591, 5678–5740, 5775–5821) | **YES — blocks Tauri async runtime** during Serato DB rewrite + rb master.db chunked INSERT transactions. |
| 3 | `consolidation_execute` (lib.rs:5179) | `async fn` | Body runs directly on async runtime; `backup_cadence_snapshot`, `execute_file_moves`, `update_serato_paths`, `open_rb_master_db_readwrite` all synchronous (lib.rs:5202–5246) | **YES — blocks async runtime** through N file moves + DB path updates. |
| 4 | `consolidation_preview` (lib.rs:5148) | `async fn` | `spawn_blocking` wraps (lib.rs:5150) | No — safe. |
| 5 | `batch_enrich_tracks` (lib.rs:2971) | `async fn` | Legitimate async — `reqwest` HTTP + `tokio::join!` of 3 provider futures + `tokio::time::sleep` (lib.rs:3168, 3175) | No — genuinely async I/O. |
| 6 | `batch_scan_missing_files` (lib.rs:1569) | `async fn` | `spawn_blocking` wraps walkdir (lib.rs:1575) | No — safe. 60s timeout cap at lib.rs:1604. |
| 7 | `batch_analyze_tracks` (lib.rs:3943) | sync `fn` | Tauri spawn_blocking thread | No (not on async runtime). But the single command serializes all tracks. |
| 8 | `detect_duplicates` (lib.rs:1769) | `async fn` | `spawn_blocking` wraps (lib.rs:1771) | No — safe. |
| 9 | `publish_tags_to_serato` (lib.rs:5080) / `publish_tags_to_rekordbox` (lib.rs:5086) | sync `fn` | Tauri spawn_blocking thread | No — safe per-call, but UI has **no** progress visibility (see §2). |
| 10 | `restore_rekordbox_backup` (lib.rs:3629) / `restore_serato_backup` (lib.rs:3527) | sync `fn` | Tauri spawn_blocking thread | No — safe per-call. **No progress events.** |
| bonus | `remove_serato_track_refs` (lib.rs:4584), `remove_rekordbox_track_refs` (lib.rs:4722), `trash_audio_files` (lib.rs:4730) | sync `fn` | spawn_blocking | No runtime blocking, but **no per-item progress events**. |

---

## 2. Progress-event coverage

Emitters (lib.rs:858, 3002, 3224, 3952, 4013, 5217, 5555–5834): `scan-progress`, `batch-enrich-progress`, `batch-analyze-progress`, `organize-progress`, `sync-progress`, `usb-export-progress`, `waveform_ready`.
Listeners (`useTaskCenter.ts:163, 175, 188, 201, 213, 225` + `AppShell.tsx:895`, `SyncPanel.tsx:130`, `OrganizePanel.tsx:346–360`, `BatchEnrichUI.tsx:202`, `HealthPanel.tsx:1309`).

| Long-running command | Emits? | Granular? |
|---|---|---|
| `analyze_libraries` | YES `scan-progress` | Granular (every 200 tracks within 6 phases, lib.rs:899–901, 970–972) |
| `batch_enrich_tracks` | YES `batch-enrich-progress` | Per-track |
| `batch_analyze_tracks` | YES `batch-analyze-progress` | Per-track |
| `consolidation_execute` | YES `organize-progress` | Throttled per 1/50 of total (lib.rs:5212–5221) |
| `cross_library_sync_execute` | YES `sync-progress` | **Only 6 coarse phase bumps** (5/15/35/50/75/95 — lib.rs:5555–5834). Zero per-track detail in a multi-thousand-track sync. |
| `export_to_usb` | YES `usb-export-progress` | Per-track |
| `batch_scan_missing_files` | **NO** progress events | — |
| `restore_rekordbox_backup` / `restore_serato_backup` | **NO** | — |
| `remove_*_track_refs`, `trash_audio_files` | **NO** | — |
| `publish_tags_to_rekordbox` / `_serato` | **NO** | — |
| `applyDupActions` (composite) | Indirect via `activity.updateTask` (HealthPanel.tsx:2081, 2096, 2111) | 3 coarse steps (10/40/70%) |

---

## 3. UI-side async coordination

- 65 `invoke(` sites; 34 are `await invoke`. Most long-running paths are Task-Center routed (`AppShell.tsx:891`, `HealthPanel.tsx:2064–2068, 1270ish analyze`, `SyncPanel.tsx:126`, `OrganizePanel.tsx`, `BackupsPanel.tsx:416`).
- **Bare-await risks** (not wrapped in Task Center, could freeze the calling panel until return):
  - `HealthPanel.tsx:323` — `await invoke("batch_flag_tracks", …)` — fast, low risk.
  - `HealthPanel.tsx:763, 766` — `await invoke("remove_rekordbox_track_refs"/"remove_serato_track_refs", { paths: [path] })` — single-track path, low risk.
  - `HealthPanel.tsx:1302` — `await invoke<HealthTrack[]>(cfg.command)` refresh after batch analyze — moderate risk on 40k libs.
  - `HealthPanel.tsx:2033, 2036, 2069` — single-item `remove_*`/`check_cross_references` bypass routing (non-bucket path).
  - `BackupsPanel.tsx:378, 504` — `await invoke("delete_backup", …)` — fast.
  - `AppShell.tsx:565` — `invoke<PlaylistResultRaw>("list_library_playlists")` on mount when no preloaded — fires without progress UI.
  - `AppShell.tsx:909` (health scan) — routed, safe.
  - `StoresPanel.tsx:332` — `await invoke<LibraryTrack[]>("list_library_tracks")` reloads full library; no progress.
- React concurrent usage: only `startTransition` (LibraryPanel.tsx:1, 917, 1426). No `useTransition`, no `useDeferredValue`, no Suspense. Blocking `useState` is the norm.

---

## 4. Health-scan architecture verdict

**Non-blocking.** `analyze_libraries` is `async fn` + `spawn_blocking` (lib.rs:837). Granular progress every 200 tracks across 6 phases feeds `scan-progress` → `useTaskCenter` + `AppShell.handleStartScan`. The React tree does **not** unmount during scan because AppShell owns state; only LibraryPanel unmounts when the user switches panels (AppShell.tsx:1821 conditional).

---

## 5. Library-load at startup verdict

**All-or-nothing.** `App.tsx:278–306` runs `Promise.allSettled([detect_libraries, list_library_tracks, list_library_playlists])` inside Splash via `preloadAll`. `list_library_tracks` + `list_library_playlists` are sync `fn` (lib.rs:1803, 1830) on spawn_blocking; they return the entire library (single `Vec<LibraryTrack>`). AppShell doesn't mount until all three settle (`App.tsx:450 → AppShell`). No streaming, no skeleton→partial. On 40k tracks, cold start = time-to-interactive = full parse + full IPC serialization of a single Vec.

---

## 6. Global-lock hazard

Static `std::sync::Mutex`es at lib.rs:472 (`RB_DATA_CACHE`), 814 (`QUALITY_THRESHOLD`), 818 (`ACTIVE_LIBRARY_FILTER`), 1249 (`HEALTH_TRACK_CACHE`), 1253 (`DUPLICATE_RESULT_CACHE`), 1258 (`METADATA_ISSUES_CACHE`), 2177 (`MEMBERSHIP_CACHE`), 5140 (`CONSOLIDATION_CACHE`). Also `CRED_CACHE` (credentials.rs:12), `PATH_CONFIG_CACHE` (config.rs:98).

No persistent `Mutex<Connection>` / DB pool — every command calls `rusqlite::Connection::open*` fresh (lib.rs:407, 535, 540, 773, 908, 3668, 4029, 4053, 4112, 4123, 4140, 4392, 4412, 4629, and health_commands.rs:172, 193, 206, 465, 488). **Pro**: no global serialization. **Con**: no connection reuse — per-call cold open on rekordbox master.db under sqlcipher is measurable.

The cache mutexes are guard-only (short critical sections, `unwrap_or_else(e.into_inner())` on poison — lib.rs:1017, 1022). No single lock serializes independent flows.

---

## 7. JobQueuePopover / ScanProgressPill

`JobQueuePopover.tsx` imports legacy `Job` type from `AppShell` (lib.rs `Job` interface at AppShell.tsx:69). `ScanProgressPill.tsx` imports `ScanState` from AppShell. Neither is rendered in AppShell.tsx (grep found only the definitions, no `<JobQueuePopover` / `<ScanProgressPill` JSX hits). **Both are legacy/unused**; Activity (`TaskCenter.tsx`) is the live system. Duplication concern = dead code, not competing progress systems.

---

## 8. Anti-pattern grep hits

1. **Module-level rusqlite opens in static cache mutex**: lib.rs:472 `RB_DATA_CACHE` clones a full `RbXmlResult` on every Health refresh (clone at lib.rs:5186 inside `consolidation_execute`).
2. **`list_library_tracks` returns full `Vec` each call** (lib.rs:1803) — `StoresPanel.tsx:332`, `enrichment.ts:68, 87`, `App.tsx:282` all re-IPC the full library. No caching, no paging.
3. **`AppShell.tsx:367` `useEffect(() => { refreshHealthCounts(); }, [])`** invokes Rust immediately on mount without coalescing.
4. **JSON.parse usage all on small localStorage blobs** (no hot-path large JSON blobs — good).
5. `.sort/.filter/.map` in render bodies: LibraryPanel gates via `useMemo` (LibraryPanel.tsx:1419) + manual virtualization (LibraryPanel.tsx:1461–1466). **90 occurrences of .sort/.filter/.map in LibraryPanel** but the hot render path reads `visibleRows = filtered.slice(startIdx, endIdx)` only — bounded by overscan.

---

## 9. Parallelism verdict in publish-to-both / sync

- `cross_library_sync_execute` runs Serato-first-then-rekordbox **serial** (lib.rs:5558 `if do_to_sr {…}` then 5658 `if do_to_rb {…}`). No `tokio::try_join!` / `tokio::join!` / parallel branch for the two DB writes.
- `batch_enrich_tracks` **does** use `tokio::join!(bp_fut, mb_fut, dc_fut)` (lib.rs:3168) — parallel across providers.
- No `publish_tags_to_both` command exists; two separate commands (`publish_tags_to_serato`, `publish_tags_to_rekordbox`, lib.rs:5079, 5085), UI calls them separately.

---

## 10. Cancellation verdict

- **Not supported** on Rust side. Zero `CancellationToken`, `AtomicBool` stop-flag, or `is_cancelled` check in long-running bodies. Grep finds `abort` only in `FeedbackPanel.tsx:89–90` (HTTP abort on feedback POST) and documentation.
- `cleanTaskRef`, `scanUnlistenRef`, `syncTaskRef`, `backupTaskRef`, `analyzeTaskRef` refs exist (HealthPanel.tsx:2064, AppShell.tsx:936, etc.) but only attach event listeners — they cannot signal Rust to stop.
- `uploadCancelledRef` (BackupsPanel.tsx:406) flips a flag the UI reads; the Rust `upload_file_to_url` (lib.rs:3582) has no cancel input — only client-side abort of subsequent polling.

---

## 11. Panel-switch performance

Conditional render (AppShell.tsx:1821, 1849, 1858, 1881–1985): `{isLibraryView ? <LibraryPanel/> : view === "library-health" ? <LibraryHealth/> : isHealthView ? <HealthPanel/> : ...}`. LibraryPanel **unmounts** on Health switch; data survives (lives in App.tsx), but virtual table + `useEffect` mount work re-runs. No `display: none` preservation.

---

## Biggest beachball risk remaining

**`cross_library_sync_execute` running synchronously on the Tauri async runtime** (lib.rs:5528) — a bidirectional sync on a 40k library performs full `std::fs::read` + `std::fs::write` of `database V2` plus thousands of chunked `rusqlite` INSERTs on master.db, inside an `async fn` body with no `spawn_blocking`. Any other Tauri command dispatched on the same runtime (Activity list refreshes, `list_library_playlists`, `get_verified_plan`, `poll_auth_callback`) will queue behind it until the sync finishes. This is the one remaining "routed but still blocking" hazard.

---

## Runtime-proven vs code-proven vs not-observed

- **Code-proven**: every verdict in §1–§11. Evidence cites file:line.
- **Runtime-proven**: none. No app execution performed.
- **Not-observed**: (a) actual IPC throughput on a 40k library (time for `list_library_tracks` return, time for `analyze_libraries` phases); (b) real UI frame-pacing during `cross_library_sync_execute`; (c) whether `applyDupActions` 10%/40%/70% progress feels granular enough in a 187-cluster cleanup; (d) cold-start time-to-first-paint vs time-to-library-interactive; (e) actual memory cost of cloning `RbXmlResult` (lib.rs:5186); (f) whether any tauri command contention manifests during sync.
