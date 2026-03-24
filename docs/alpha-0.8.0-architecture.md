# Cadence Alpha 0.8.0 — Architecture Migration Plan

## PART 1 — Current State Audit

### Codebase Summary

| Layer | Files | Lines | Tech |
|-------|-------|-------|------|
| Rust/Tauri | `src-tauri/src/lib.rs` (monolith) | 8,908 | Rust, rusqlite, symphonia, lofty, rustfft |
| React/TS | 50 files in `src/` | ~12,400 | React 19, TypeScript, Vite 7, Tauri API |
| CSS | 23 files in `src/` | ~13,900 | Vanilla CSS (no preprocessor) |
| Python | 7 files in `backend/cadence/` | 2,120 | FastAPI, SQLAlchemy, urllib |
| Config | `tauri.conf.json`, `Cargo.toml`, `package.json` | — | Tauri 2, Vite |

### Architecture Classification

#### A. UI-only — Reusable as-is

These files are pure React UI with no backend coupling beyond Tauri `invoke()`:

| File | Lines | Notes |
|------|-------|-------|
| `src/Splash.tsx` + `.css` | 173+392 | Splash screen, pure UI + audio fetch |
| `src/PermissionsGate.tsx` + `.css` | 172+284 | macOS permissions check, pure UI |
| `src/Onboarding.tsx` | 999 | Onboarding wizard, uses `detect_libraries` invoke |
| `src/components/Commander.tsx` + `.css` | Commander palette | Pure UI |
| `src/components/Toast.tsx` + `.css` | Toast notification | Pure UI |
| `src/components/TooltipSystem.tsx` + `.css` | Tooltip system | Pure UI |
| `src/components/UpdateBanner.tsx` + `.css` | Update notification | Pure UI (fetches version.json) |
| `src/components/DJLogos.tsx` | SVG logos | Pure UI |
| `src/components/TurntableVinyl.tsx` | Vinyl animation | Pure UI |
| `src/components/UpgradeGate.tsx` + `.css` | Plan gate | Uses entitlements hook |
| `src/components/AccountTray.tsx` + `.css` | Account tray | Uses auth hook |
| `src/components/ScanProgressPill.tsx` | Scan progress | Pure UI |
| `src/components/JobQueuePopover.tsx` | Job queue | Pure UI |
| `src/components/HelpPanel.tsx` | Help panel | Pure UI |
| `src/components/TrayPanel.tsx` | System tray | Pure UI |
| `src/TrayApp.tsx` + `.css` | Tray window | Pure UI |
| All CSS files | ~13,900 | Design tokens, panel styles |
| `src/fonts/fonts.css` | 19 | Font declarations |
| `src/camelot.ts` | Camelot wheel | Pure utility |
| `src/changelog.ts` | Changelog data | Pure data |
| `src/types/playlist.ts`, `css.ts` | Type definitions | Pure types |
| `src/lib/normalizePath.ts` | Path normalization | Pure utility |
| `src/lib/semver.ts` | Version comparison | Pure utility |
| `src/lib/tooltips.ts` | Tooltip definitions | Pure data |

#### B. UI + Backend Boundary — Needs Adapters

These files make Tauri `invoke()` calls. The invoke interface is the migration seam:

| File | Lines | Invoke Commands Used | Adaptation |
|------|-------|---------------------|------------|
| `src/AppShell.tsx` | 1,777 | `set_active_library_filter`, `rename_cadence_playlist`, `delete_cadence_playlist`, `set_quality_threshold`, `start_window_drag`, `toggle_maximize`, `update_smart_playlist_rules` | Thin adapter — invoke names stay identical |
| `src/App.tsx` | 450 | `show_window_gentle`, plus HTTP calls for feedback/auth | Thin adapter |
| `src/panels/LibraryPanel.tsx` | 2,460 | `remove_rekordbox_track_refs`, `remove_serato_track_refs`, `check_cross_references` | Invoke stays same |
| `src/panels/HealthPanel.tsx` | 2,052 | `clear_health_track_by_path`, `remove_rekordbox_track_refs`, `remove_serato_track_refs` | Invoke stays same |
| `src/panels/BackupsPanel.tsx` | 661 | `delete_backup` | Invoke stays same |
| `src/panels/SettingsPanel.tsx` | 405 | `set_library_paths`, `set_quality_threshold`, `clear_cache` | Invoke stays same |
| `src/panels/OrganizePanel.tsx` | 505 | Uses consolidation/organize from AppShell props | Indirect |
| `src/panels/SyncPanel.tsx` | 456 | Uses sync from AppShell props | Indirect |

**Key insight**: The frontend talks to Rust via ~82 registered `invoke` commands. The migration strategy is to **keep the invoke interface identical** while refactoring the Rust backend underneath.

#### C. Backend Logic — Should Migrate to Rust First

Already in Rust (`lib.rs`) — these need to be **refactored from monolith to modules**, not rewritten:

| Responsibility | Current Location | Lines (approx) | Priority |
|---|---|---|---|
| Rekordbox XML parsing | `lib.rs:1016-1175` | 160 | HIGH — core feature |
| Rekordbox master.db reading | `lib.rs:802-968` | 166 | HIGH — DB-backed workflow |
| Serato binary parsing | `lib.rs:390-530` | 140 | HIGH — core feature |
| Health analysis + persistence | `lib.rs:1215-2100` | 885 | HIGH — durable analysis |
| Duplicate detection | `lib.rs:2207-2575` | 370 | HIGH — core feature |
| File consolidation | `lib.rs:6974-7450` | 475 | HIGH — core pillar |
| Tag reading/writing (lofty) | `lib.rs:6262-6870` | 600 | HIGH — metadata |
| Waveform analysis (symphonia+fft) | `lib.rs:4171-4435` | 264 | MEDIUM |
| Backup system | `lib.rs:4754-5265` | 510 | MEDIUM |
| Playlist management | `lib.rs:2804-3620` | 816 | MEDIUM |
| Cadence playlists (JSON) | `lib.rs:3585-3720` | 135 | LOW |
| Cross-library sync | `lib.rs:5592-8392` | 2800 | HIGH — complex |
| Entitlement verification | `lib.rs:184-390` | 206 | LOW — works fine |
| Window management | `lib.rs:4518-4660` | 142 | LOW — works fine |

#### D. Backend Logic — Should Stay Python for Now

| Module | Lines | Reason to Keep Python |
|---|---|---|
| `metadata_search.py` | 286 | HTTP API clients (Apple Music, Spotify, SoundCloud) — rapid iteration, easy to change |
| `metadata_analyzer.py` | 195 | Cross-service scoring — depends on metadata_search |
| `oauth.py` | 357 | OAuth flows — complex, browser-dependent, works |

**Note**: `importer.py` (246 lines), `database.py` (129 lines), `relocator.py` (398 lines), and `api.py` (508 lines) are **DEAD CODE** for the desktop app. The Tauri app does NOT use the Python FastAPI backend at all for core functionality. The frontend's `fetch()` calls all go to `cadencedj.com/api/*` (the web backend), NOT to the Python FastAPI server.

The Python `backend/` directory is a **legacy parallel implementation** that is not used by the running desktop app.

#### E. Data Model / Contract Problems

1. **Monolithic lib.rs (8,908 lines)**: Everything in one file. No module boundaries. Shared mutable state via `static Mutex`. This is the #1 architectural problem.

2. **Two SQLite databases, unclear ownership**:
   - Rust owns `~/Library/Application Support/Cadence/analysis.db` (health tracks, analysis summaries, duplicates)
   - Python owns `~/Music/Cadence/cadence.db` (tracks, playlists, hot cues, beatgrids) — **but the desktop app doesn't use it**
   - Alpha should unify on a single Rust-owned SQLite database

3. **In-memory caches with Mutex**: `HEALTH_TRACK_CACHE`, `MEMBERSHIP_CACHE`, `DUPLICATE_RESULT_CACHE`, `RB_DATA_CACHE`, etc. — all `static Mutex<Option<T>>`. Works but fragile.

4. **rekordbox data dual-path**: XML parsing (exported XML) AND master.db reading (encrypted SQLite via sqlcipher). Both paths exist in the same monolith.

5. **No clear job/task system**: `analyze_libraries` runs synchronously on the Tauri command thread, emitting progress events. No background worker queue.

---

## PART 2 — Target Alpha 0.8.0 Architecture

### Repo / Folder Structure

```
Cadence-v0.8.1/
├── src/                          # React/TS frontend (UNCHANGED)
├── src-tauri/
│   ├── src/
│   │   ├── main.rs               # Entry point (unchanged)
│   │   ├── lib.rs                # Slim: just Tauri setup + command registration
│   │   ├── commands/             # NEW: Tauri command handlers (thin wrappers)
│   │   │   ├── mod.rs
│   │   │   ├── library.rs        # detect_libraries, list_library_tracks, etc.
│   │   │   ├── health.rs         # analyze_libraries, get_*_tracks, etc.
│   │   │   ├── duplicates.rs     # detect_duplicates, export_rekordbox_cleanup_xml
│   │   │   ├── playlists.rs      # all playlist commands
│   │   │   ├── consolidation.rs  # consolidation_preview, consolidation_execute
│   │   │   ├── sync.rs           # cross_library_sync_preview/execute
│   │   │   ├── tags.rs           # batch_write_tags, publish_tags_*
│   │   │   ├── backups.rs        # backup/restore commands
│   │   │   ├── window.rs         # window management commands
│   │   │   ├── auth.rs           # entitlement, keychain, device commands
│   │   │   └── settings.rs       # library paths, config, cache
│   │   ├── core/                 # NEW: Pure business logic (no Tauri dependency)
│   │   │   ├── mod.rs
│   │   │   ├── rekordbox.rs      # rekordbox XML + master.db parsing
│   │   │   ├── serato.rs         # Serato binary parsing
│   │   │   ├── analysis.rs       # Health analysis engine
│   │   │   ├── duplicates.rs     # Duplicate detection engine
│   │   │   ├── consolidation.rs  # File consolidation engine
│   │   │   ├── tags.rs           # Tag read/write via lofty
│   │   │   ├── waveform.rs       # Waveform analysis via symphonia
│   │   │   ├── sync.rs           # Cross-library sync engine
│   │   │   └── models.rs         # Shared data types
│   │   ├── db/                   # NEW: SQLite persistence layer
│   │   │   ├── mod.rs
│   │   │   ├── schema.rs         # DDL, migrations
│   │   │   ├── analysis_store.rs # Health/analysis persistence
│   │   │   └── connection.rs     # Connection pool / manager
│   │   └── state.rs              # NEW: App state management (replaces static Mutexes)
│   └── Cargo.toml
├── backend/                      # Python (LEGACY — kept for reference)
│   └── cadence/
│       ├── metadata_search.py    # KEEP: metadata enrichment worker
│       └── metadata_analyzer.py  # KEEP: cross-service analysis
├── docs/                         # Architecture docs
└── ...
```

### Responsibility Map

| Layer | Owns | Does NOT Own |
|-------|------|-------------|
| **Rust core/** | All local data processing: rekordbox/Serato parsing, health analysis, duplicate detection, consolidation, tag R/W, waveform analysis, sync, backup | Auth flows, billing, remote API calls |
| **Rust db/** | Single SQLite database, all local persistence, schema migrations | Cloud storage |
| **Rust commands/** | Tauri command interface (thin wrappers calling core/) | Business logic |
| **React/TS** | All UI rendering, user interaction, design system | Data processing, file I/O |
| **Python** | Metadata enrichment (Apple/Spotify/SoundCloud search), audio fingerprinting (future) | Everything else |
| **Web backend (cadencedj.com)** | Auth, billing, entitlements, cloud backup, device management, feedback, analytics | Local data |

### SQLite Ownership

**Single database**: `~/Library/Application Support/Cadence/cadence.db`

Schema (unified):
- `analysis_meta` — scan metadata, counts, fingerprints
- `health_tracks` — per-track health data
- `library_cache` — cached track listing (rekordbox + Serato merged)
- `duplicate_clusters` — persisted duplicate analysis
- `consolidation_log` — audit trail for file moves
- `tag_write_log` — audit trail for tag modifications
- `source_db_writes` — preview/apply log for rekordbox/Serato writes

**Cadence NEVER modifies source databases (rekordbox master.db, Serato database V2) without explicit user preview + apply.**

### Job / Background Processing Model

- Tauri async commands run on tokio runtime (already the case)
- Progress emitted via `app.emit("analysis-progress", ...)` (already the case)
- Future: dedicated background worker thread pool for heavy analysis
- Python worker: spawned as a subprocess only when metadata enrichment or audio fingerprinting is needed

### Safety / Preview / Apply Model

For any write to source DJ databases:
1. **Preview**: Show user exactly what will change
2. **Confirm**: User explicitly approves
3. **Backup**: Automatic backup before write
4. **Apply**: Execute write
5. **Log**: Record in `source_db_writes` table
6. **Verify**: Confirm write succeeded
7. **Undo path**: Backup enables rollback

### Durable Analysis Persistence

- All analysis results persist to SQLite (already partially done)
- Freshness check via source file mtime fingerprinting (already done)
- Cache identity: content-based hash (file size + mtime + first 4KB hash) — not just path
- Analysis survives app restart, library path changes, file moves

---

## PART 3 — UI/UX Preservation Strategy

| Area | Decision | Rationale |
|------|----------|-----------|
| AppShell | **Reuse unchanged** | Shell structure, sidebar, nav, status bar — all pure UI with invoke calls that will have identical signatures |
| Splash / Onboarding / Permissions | **Reuse unchanged** | Pure UI, no backend coupling beyond `detect_libraries` |
| HealthPanel | **Reuse unchanged** | Calls invoke commands; command signatures stay identical |
| LibraryPanel | **Reuse unchanged** | Same invoke interface |
| AccountPanel | **Reuse unchanged** | Calls web API (cadencedj.com), not local backend |
| BackupsPanel | **Reuse unchanged** | Calls invoke commands with stable signatures |
| OrganizePanel | **Reuse unchanged** | Receives data via props from AppShell |
| SyncPanel | **Reuse unchanged** | Receives data via props from AppShell |
| StoresPanel | **Lightly adapted** | Calls web API for metadata search — may need adapter when Python metadata search moves to Rust or becomes a local subprocess |
| SettingsPanel | **Reuse unchanged** | Simple invoke calls |
| FeedbackPanel | **Reuse unchanged** | Calls web API |
| PrepPanel | **Reuse unchanged** | Minimal, pure UI |
| Design tokens / CSS | **Reuse unchanged** | All vanilla CSS, no backend coupling |
| Tauri window config | **Reuse unchanged** | tauri.conf.json stays identical |
| Frontend invoke calls | **Reuse unchanged** | This IS the migration seam — keep command names + signatures identical |
| Settings / cache / persistence | **Wrapped behind new interface** | Move from static Mutex to proper state management |
| Account / billing / device | **Reuse unchanged** | Web API calls, not affected by local architecture |

**Result: 0 frontend files need rewriting. The entire migration is backend-only.**

---

## PART 4 — Migration Priority Order

### Step 1: Rust Module Extraction (Foundation)
- **Purpose**: Break 8,908-line monolith into modules
- **Why now**: Every subsequent step depends on clean module boundaries
- **Areas touched**: `src-tauri/src/lib.rs` → split into `commands/`, `core/`, `db/`, `state.rs`
- **Risk**: LOW — pure refactor, no behavior change
- **Acceptance**: All 82 invoke commands work identically, `cargo check` passes
- **Unchanged**: All frontend code, all behavior

### Step 2: SQLite Persistence Unification
- **Purpose**: Single Rust-owned database with proper schema
- **Why now**: Foundation for durable analysis, audit trails, safe writes
- **Areas touched**: `db/schema.rs`, `db/connection.rs`, `db/analysis_store.rs`
- **Risk**: LOW-MEDIUM — must migrate existing analysis.db data
- **Acceptance**: Analysis persistence works, freshness check works, data survives restart
- **Unchanged**: Frontend, invoke interface, behavior

### Step 3: Health Analysis Engine Hardening
- **Purpose**: Make health analysis durable, actionable, content-addressed
- **Why now**: Health is a core product pillar; current implementation is good but needs content-based identity
- **Areas touched**: `core/analysis.rs`, `db/analysis_store.rs`
- **Risk**: MEDIUM — must preserve existing behavior while adding capability
- **Acceptance**: Health scan produces same results, plus content-based cache identity
- **Unchanged**: HealthPanel UI, invoke signatures

### Step 4: Safe Source DB Write Layer
- **Purpose**: Preview-first, explicit-apply, audit-logged writes to rekordbox/Serato
- **Why now**: Data safety is the #1 product priority
- **Areas touched**: `core/rekordbox.rs`, `core/serato.rs`, `db/` (write log)
- **Risk**: HIGH — touches source databases
- **Acceptance**: All source DB writes go through preview → confirm → backup → apply → log pipeline
- **Unchanged**: Frontend (already uses preview/confirm flow)

### Step 5: Consolidation Engine Hardening
- **Purpose**: File consolidation with full audit trail, rollback capability
- **Why now**: Core product pillar, current implementation works but lacks audit trail
- **Areas touched**: `core/consolidation.rs`, `db/` (consolidation log)
- **Risk**: MEDIUM — file moves are destructive
- **Acceptance**: Consolidation produces identical results plus audit log
- **Unchanged**: OrganizePanel UI

### Step 6: Metadata Enrichment Bridge
- **Purpose**: Bridge Python metadata search into Rust via subprocess
- **Why now**: Removes web API dependency for metadata enrichment
- **Areas touched**: New Rust subprocess spawner, Python worker protocol
- **Risk**: LOW — additive, doesn't replace anything
- **Acceptance**: Metadata search works locally without web backend
- **Unchanged**: StoresPanel UI (adapter layer)

---

## PART 5 — Best First Migration Slice

### Recommended: Step 1 — Rust Module Extraction

**Why this is the best first slice:**

1. **Foundational**: Every subsequent migration step is easier with clean modules
2. **Zero risk to data**: Pure refactor, no behavior change, no database changes
3. **Immediately valuable**: Makes the codebase understandable, testable, maintainable
4. **Proves the architecture**: Demonstrates that the monolith CAN be decomposed without breaking anything
5. **Fast verification**: `cargo check` + all existing invoke commands work = done
6. **No frontend changes**: Zero UI risk

**What it involves:**
- Extract `lib.rs` functions into `commands/`, `core/`, `db/`, `state.rs` modules
- Replace `static Mutex` globals with Tauri managed state
- Keep all function signatures identical
- Keep all invoke command names identical

**What it does NOT involve:**
- No new features
- No database schema changes
- No frontend changes
- No Python changes
- No new dependencies

---

## PART 6 — Physical Codebase Strategy

### Recommended: Same repo, Git branch

**Structure**: `alpha/0.8.0` branch in the existing `Cadence-v0.8.1` repo

**Why:**
- Maximum frontend reuse (literally the same files)
- Easy comparison: `git diff main..alpha/0.8.0`
- Easy to abandon: just delete the branch
- No symlink/copy complexity
- No dependency sync issues
- Git worktree available for parallel development

**Alternative considered and rejected:**
- New sibling repo: Too much duplication, harder to keep frontend in sync
- Same repo parallel folders: Confusing, duplicate code
- Feature flags: Too complex for this scope

---

## PART 7 — Risk Register

### 1. Frontend/Backend Contract Drift
- **Why it matters**: If invoke command signatures change, frontend breaks
- **Containment**: Keep command names + signatures identical; enforce via integration test
- **Early warning**: `cargo check` fails, or frontend invoke call returns error
- **Mitigation**: Type-safe command signatures with serde

### 2. Duplicate Logic (Rust modules vs monolith)
- **Why it matters**: Two implementations of the same thing = bugs
- **Containment**: Extract, don't rewrite. Move code, don't copy.
- **Early warning**: Different results from same input
- **Mitigation**: Module extraction is a move operation, not a rewrite

### 3. Schema Drift
- **Why it matters**: analysis.db schema must be compatible
- **Containment**: Versioned migrations, backward-compatible additions only
- **Early warning**: `rusqlite` errors on startup
- **Mitigation**: Migration version tracking, rollback path

### 4. Source DB Write Risk
- **Why it matters**: Corrupting rekordbox master.db or Serato database V2 = catastrophic
- **Containment**: Preview-first, backup-before-write, audit log, never silent
- **Early warning**: User reports unexpected changes in rekordbox/Serato
- **Mitigation**: Automatic backup before every write, rollback capability

### 5. Performance Regression
- **Why it matters**: Module extraction adds function call overhead, module boundaries
- **Containment**: Benchmark critical paths (library scan, health analysis)
- **Early warning**: Noticeably slower scan or panel load
- **Mitigation**: Minimal — function call overhead is negligible

### 6. Complexity Explosion
- **Why it matters**: Too many modules = harder to understand than monolith
- **Containment**: Max 12 modules in core/, max 12 in commands/
- **Early warning**: New contributor can't find where something lives
- **Mitigation**: Clear naming, module-per-domain, README in each dir

### 7. Loss of Polished UX
- **Why it matters**: The current UX is refined and trusted
- **Containment**: ZERO frontend changes in Step 1
- **Early warning**: Any visual difference = bug
- **Mitigation**: Frontend is completely untouched

---

## PART 8 — Decision Summary

### Recommended Structure
- `alpha/0.8.0` branch in existing repo
- Rust backend refactored into modules: `commands/`, `core/`, `db/`, `state.rs`
- Frontend completely unchanged
- Python kept for metadata search only

### What Should Be Reused Unchanged
- **ALL frontend code** (React/TS + CSS) — zero changes
- **All invoke command names and signatures** — this is the migration seam
- **All Tauri plugins and window config**
- **All auth/billing/account flows** (web API)

### What Should Migrate First
- **Rust module extraction** (Step 1) — break monolith into clean modules
- This is the foundation that makes everything else possible

### What Should Stay Python for Now
- `metadata_search.py` — HTTP API clients for music services
- `metadata_analyzer.py` — cross-service scoring
- Future: audio fingerprinting (new Python worker, not yet built)

### What Success Looks Like
1. `lib.rs` goes from 8,908 lines to ~200 (just setup + registration)
2. All 82 invoke commands work identically
3. Frontend is byte-for-byte unchanged
4. `cargo check` and `cargo build` pass
5. App launches, all panels work, all features work
6. Clear module boundaries make subsequent migration steps straightforward
