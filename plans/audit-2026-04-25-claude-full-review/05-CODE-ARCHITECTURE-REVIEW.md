# Code Architecture Review

Architectural read of the DJ codebase as of HEAD `9a25487`. Concern maps for the four monoliths, then app-wide patterns.

---

## Monolith inventory

| File | Lines | Concern density | Class |
|---|---:|---|---|
| `src-tauri/src/lib.rs` | 6,957 | 105 commands, 22 domains (mostly extracted), Utilities + State plumbing remain | R-3 split |
| `src/panels/HealthPanel.tsx` | 3,905 | 25 useState · 43 invokes · 16 addTasks · 6 drilldowns + Overview + Duplicates | R-1 split |
| `src/panels/LibraryPanel.tsx` | 3,556 | virtualized table · deck · selection · playlists · bulk · stats · modals | R-2 split |
| `src/AppShell.tsx` | 2,419 | nav · panel routing · topbar · health tray · feedback banner · update banner · hero state | R-9 (provisional) split |

Adjacent (under monolith threshold but worth tracking):

| File | Lines | Note |
|---|---:|---|
| `src-tauri/src/core/anlz.rs` | 1,407 | Audio analysis lib; appropriate density. |
| `src/panels/StoresPanel.tsx` | 1,288 | Music-Stores beta — provider abstraction would tighten. |
| `src/panels/OrganizePanel.tsx` | 1,228 (+150 unstaged) | Has uncommitted work; decide before RC. |
| `src/panels/AccountPanel.tsx` | 1,005 | Auth + billing + danger-zone in one file; bounded split candidate. |
| `src-tauri/src/core/enrichment.rs` | 907 | OK. |

---

## R-1 — HealthPanel split plan

**Why split:** 25 useState, 43 IPC invokes, 16 task types, 6 drilldowns + Overview + Duplicates. A change in one drilldown risks regressions in others.

**Bounded extraction map** (read this in order; do them in separate PRs):

1. **`src/panels/health/QualityCoach.tsx`** — Replace flow, threshold state, Quality Coach modal. Pulls from current `HealthPanel.tsx:1075-1509` + handlers `:831, 988-1010, 1160-1200, 1318, 1648-1680`. ~600 lines.
2. **`src/panels/health/MissingTags.tsx`** — Enrichment tier caching, safe-match auto-apply, BatchEnrichUI binding. Pulls from `HealthPanel.tsx:212-368, 1546-1639`. ~500 lines.
3. **`src/panels/health/Duplicates.tsx`** — Cluster review, restore branching, applyDupActions. Pulls from `HealthPanel.tsx:2614-3200`. ~700 lines. **Largest extract; do last.**
4. **`src/panels/health/MissingFiles.tsx`** — Relocate, scan, batch-relocate. Pulls from `HealthPanel.tsx:200-208, 520-600, 757-799, 1119-1145, 1642-1644, 1764-1817`. ~400 lines.
5. **`src/panels/health/SyncConflicts.tsx`** — Per-track resolve, batch resolve, gap-fill. Pulls from `HealthPanel.tsx:612-710, 988-1010, 1200-1310`. ~500 lines.
6. **`src/health-next/LibraryHealth.tsx`** — *already exists*; promote to canonical Health Overview component; remove duplication.

**Shared dependencies:**
- `src/lib/healthRestore.ts` — extract restore logic that's currently triplicated at `HealthPanel.tsx:2699-2721`.
- `src/lib/healthTaskRouting.ts` — wrap `addTask` with the standard 7-question contract for health flows.
- `src/components/HealthDrilldownShell.tsx` — common chrome (header, banner, list, batch bar).

**Test strategy:** preserve the existing `quality.test.ts`, `healthCountsReconcile.test.ts`, `dangerConfirmModal.test.ts`. Add per-extract test files. Land each PR with no behavior change first; refactor inside the new file in the next PR.

---

## R-2 — LibraryPanel split plan

**Why split:** owns table, deck, selection, playlists, bulk, stats, modals. Coupling is the source of bugs (the row-key bug fixed in `ae3bc43` lived here).

**Extraction map:**

1. **`src/panels/library/LibraryTable.tsx`** — virtualized table, columns, sort, search. Currently `LibraryPanel.tsx:2600-2900` virtualization area + columns. ~800 lines.
2. **`src/panels/library/DeckController.tsx`** — deck loader, transport, waveform display. ~400 lines.
3. **`src/panels/library/LibrarySelection.tsx`** — selection model + cmd/shift/cmd+a primitives. Reuses `src/lib/selection.ts`. ~200 lines.
4. **`src/panels/library/PlaylistTree.tsx`** — sidebar playlist render + drag-drop. ~400 lines.
5. **`src/panels/library/BulkActionBar.tsx`** — already partially exists at `src/components/LibraryBulkActionBar.tsx`; consolidate.
6. **`src/panels/library/LibraryStats.tsx`** — track counts, source breakdown, last-modified. ~150 lines.

**Shared:** `src/lib/libraryRowKey.ts` (already extracted), `src/lib/selection.ts` (already exists), `src/lib/keyCompat.ts` (Camelot harmonic compat).

**Test strategy:** keep `libraryRowKey.test.ts`, `selection.test.ts`. Add per-extract.

---

## R-3 — lib.rs split plan

**State at HEAD:** 105 `#[command]` functions registered in `generate_handler!` (`lib.rs:6140-6252`). 22 domains mostly extracted to `core/*`. Remaining in `lib.rs`:

| Cluster | Approx commands | Recommendation |
|---|---:|---|
| Window / tray / app glue | ~6 | Stay in `lib.rs` (UI lifecycle). |
| Cache state (CONSOLIDATION_CACHE, etc.) | ~3 | Stay (state plumbing). |
| Config + library paths | ~6 | Stay or extract to `core/config_commands.rs`. Borderline. |
| Auth wrappers | ~5 | Extract to `core/auth_commands.rs`. ~150 lines. |
| Cloud (`prepare_cloud_backup`, `upload_file_to_url`, `delete_temp_file`) | 3 | **See cloud-canon final decision; extract to `core/cloud_commands.rs` ONLY if Option B (formalized dual destination) is chosen. Otherwise gate or remove.** |
| Misc (cache_size, get_app_version, etc.) | ~3 | Stay. |

**Realistic 1.0 target:** `lib.rs` at ~3,500-4,000 lines containing State setup, `generate_handler!`, and UI glue. Extracting auth + cloud takes 2-3 days. Don't touch the registration macro structure.

---

## R-9 — AppShell.tsx (provisional split)

**Why provisional:** AppShell at 2,419 lines is below the 3k threshold for an explicit rewrite candidate, but the concern density is high (panel routing + topbar + sidebar + Activity glue + feedback banner + update banner + hero state). If it crosses 3,000 lines or starts owning new concerns, escalate to R-9.

**Suggested extracts (defer to 1.0 should-fix):**
- `src/shell/Sidebar.tsx` — playlist tree, nav arrays.
- `src/shell/Topbar.tsx` — search, Cmd+K, health tray, status signals.
- `src/shell/PanelRouter.tsx` — panel selection logic.

---

## App-wide patterns to formalize

### Pattern 1: Activity-routed long action

Repeated shape across `BackupsPanel::handleCleanup`, `BackupsPanel::executeRestore`, Organize `applyBucket`, Health `applyDupActions`, Sync `handleSync`, Export's done-mapping:

```ts
const taskId = activity.addTask(taskType, label);
try {
  await invoke<X>(...);
  activity.updateTask(taskId, detail, progress);
  if (clean) activity.markCompleted(taskId);
  else if (warnings) activity.markNeedsReview(taskId, reviewTarget, reviewAction);
  else activity.markFailed(taskId, error);
} catch (e) {
  activity.markFailed(taskId, String(e));
}
```

**Recommendation:** extract `runActivityTask({ type, label, run, terminal })` helper to `src/lib/activityTask.ts`. **DEFER** until a clear 4th-callsite improvement (today still 3-4). Don't extract prematurely.

### Pattern 2: Source-qualified row identity

Already extracted: `libraryRowKey`, `organizeRowId`, `syncTrackPreviewKey`, `syncExecutionFilePaths`. **Pattern is healthy.** Continue applying when new tabular surfaces ship.

### Pattern 3: Selection primitive

`src/lib/selection.ts` has `pruneSelectionToVisibleIds`, `headerCheckboxState`, `getApplicableConflictIds`. Used in OrganizePanel; not yet adopted in LibraryPanel/HealthPanel selection. **R-9 consolidation candidate at 1.0.**

### Pattern 4: Virtualized list

Each tabular surface (Library, Health drilldowns, Organize, Sync) re-implements virtualization. **R-10 candidate at 1.0:** `src/components/VirtualList.tsx` primitive.

### Pattern 5: Destructive confirm

`DangerConfirmModal` exists, has 1 caller via `BackupsCleanupModal`. Migrate AccountPanel + BackupsPanel row-delete (R-8 partial; full migration at 1.0).

---

## Hardcoded debt by file (approximate)

| Surface | hex colors | inline `style={{` | sub-12px | font-size decls (CSS+TSX) |
|---|---:|---:|---:|---:|
| `src/AppShell.tsx` | 42 | ~70 | 2 | ~50 |
| `src/Onboarding.tsx` | ~25 | many | several | many |
| `src/panels/HealthPanel.tsx` | many | many | 2 specific (`:95`, `:128`) | many |
| `src/panels/LibraryPanel.tsx` | many | many | several | many |
| **app-wide totals** | **759** | **528** | **63** | **983** |

**Migration discipline:** each panel split (R-1, R-2) should bring the affected file's hex/inline-style count down by ≥50% as part of the diff, not as a follow-up sweep. App-wide goal: <50 hex literals by 1.0.

---

## Test architecture

**State:** 15 test files / 190 tests at HEAD. Lib-pattern: pure helpers in `src/lib/*` with companion tests in `tests/`. Strong contract pinning for rowKey, organizeIdentity, syncPreviewIdentity, dangerConfirmModal, backupsCleanup, dup substitute.

**Gaps:**
- No E2E coverage. `find . -name "playwright.config.*"` returns only `website/`. The `07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md` documents a path to fix this.
- No fixture/seeded library at the repo level.
- No CI gate. No GitHub Actions, no `.husky/` configured.
- Rust tests are 87 unit tests in `cargo test --lib`; no Tauri integration tests.

**1.0 ask:**
- Add `playwright.config.ts` at repo root (separate from `website/playwright.config.ts`).
- Add `tests/fixtures/` with seeded rekordbox + Serato libraries (small but realistic).
- Add Tauri integration test for deep-link receipt (S-8 8.7 escape valve).
- Add `.github/workflows/ci.yml` running tsc + vitest + cargo + Playwright on PR.

---

## Rust write-integrity (the load-bearing strength)

These are the truth-by-execution pillars; preserve them under any refactor:

- `core/rb_conn.rs:43` `with_transaction` — atomic DB+XML mutations, busy_timeout 3000ms, explicit rollback.
- `core/serato.rs:402` `substitute_or_remove_otrk_blocks` — 5 unit tests, dup-cleanup playlist preservation.
- Backup-before-write contract — `core/rb_conn.rs:8` comment: "callers are responsible for backup-before-write." Honored at every removal IPC site.
- IPC validation: every `Vec<String>` path receiver checks `is_empty` and normalizes via `normalize_path`.

**Don't touch any of this without test cover and explicit decision.**

---

## Cargo warnings (14 at HEAD)

| Source | Count | Action |
|---|---:|---|
| `objc` macro `cargo-clippy` cfg drift (12 instances at `lib.rs:6363-6381`) | 12 | Bump objc dependency or `#[allow(unexpected_cfgs)]`. |
| Unused `mut` at `core/credentials.rs:118` | 1 | Remove `mut`. |
| Misc | 1 | Triage. |

Total: ~30 minutes for 0.9.7 trivial cleanup.

---

## Dead code at HEAD

| Symbol | Path | Action |
|---|---|---|
| `JobQueuePopover` | `src/components/JobQueuePopover.tsx` | Delete (no consumers). |
| `ScanProgressPill` | `src/components/ScanProgressPill.tsx` | Delete (no consumers). |
| `cloudBackup.ts` | `src/lib/cloudBackup.ts` | Delete (no consumers post-C-13). Wait for cloud-canon final decision. |
| `load_serato_autotags` re-export | `core/anlz.rs` | Remove orphan re-export. |
| `parse_pwav_to_waveform` | `core/anlz.rs` | Verify; if unused, remove. |

---

## Observability

**State:** none beyond `console.error` and `ErrorBoundary`. **0.9.7 should-fix** to add `Settings → Export Diagnostics`. **1.0 should-fix** to add structured logging via a lightweight logger that pipes Activity events + console errors into a circular buffer flushable to disk.

---

## Build / perf

- Single chunk: `index-*.js 889 kB`, `index-*.css 419 kB`.
- WAV assets: `1.58 MB + 1.84 MB`.
- No code splitting per panel.
- No cold-start measurement on a 40k-track library.

**1.0 perf project:**
1. `vite.config.ts` `manualChunks` for panels.
2. Lazy-load wav assets behind first-use trigger.
3. Cold-start telemetry baseline on 40k.
4. Memory snapshot on `npm run desktop` → bundled into release notes.

---

## What this codebase does well

- Truth-by-execution Rust write contracts.
- Test discipline at the helper level (15 files, 190 tests, contract-pinning).
- Activity/Task Center API is robust (14 task types, terminal mapping, persistence, virtualization).
- Source-qualified row identity is consistently applied (libraryRowKey, organizeRowId, syncTrackPreviewKey).
- Audit-evidence skepticism — multiple Codex claims that are stale at HEAD have been verified false (sync `file_paths:[]`, library row keys, organize cache).

The codebase is closer to product than the audit folders suggest. Most 1.0 work is *bounded* split + design polish, not rewrite.
