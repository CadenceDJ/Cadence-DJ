# Cadence Alpha 0.8.0 — Architecture Migration Plan

## PART 1 — Current State Audit

### Codebase Summary

| Layer | Files | Lines | Tech |
|-------|-------|-------|------|
| Rust/Tauri | `src-tauri/src/lib.rs` + `core/` modules | 7,249 + 1,909 | Rust, rusqlite (bundled-sqlcipher), symphonia, lofty, rustfft |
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
│   │   │   ├── rekordbox.rs      # rekordbox master.db parsing (DB-only, no XML)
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
│   │   │   └── connection.rs     # Connection manager (bundled sqlcipher for rb master.db)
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
- Python: DEAD CODE for desktop app. Metadata enrichment will be Rust-native (reqwest + chromaprint). Python removal deferred until Rust replacement is built (steps 4–6 of rebuild order).

### Safety / Preview / Apply Model

For any write to source DJ databases:
1. **Preview**: Show user exactly what will change
2. **Confirm**: User explicitly approves
3. **Backup**: Automatic backup before write
4. **Apply**: Execute write via bundled sqlcipher (in-process, no external CLI)
5. **Log**: Record in `source_db_writes` table
6. **Verify**: Confirm write succeeded
7. **Undo path**: Backup enables rollback

### Rekordbox Access Standard (FOUNDATIONAL RULE)

**All rekordbox master.db reads AND writes use bundled sqlcipher via rusqlite.**

- `open_rb_master_db_readonly(path)` for reads
- `open_rb_master_db_readwrite(path)` for writes
- Both share `_open_rb_master_db_with_flags()` with SC3/SC4 auto-detection
- **No external sqlcipher CLI dependency.** Not for reads, not for writes, not for diagnostics.
- `check_sqlcipher_status()` always returns `available: true, bundled: true`
- This is a trust, data-safety, and product-quality rule — not just a tooling preference.
- Backup-before-write is mandatory for all write paths.
- Errors must be calm and clear, never blame the user for missing tools.

### Durable Analysis Persistence

- All analysis results persist to SQLite (already partially done)
- Freshness check via source file mtime fingerprinting (already done)
- Cache identity: content-based hash (file size + mtime + first 4KB hash) — not just path
- Analysis survives app restart, library path changes, file moves

---

## PART 3 — UI/UX Migration Standard

### Core Rule

Alpha preserves the recognizable Cadence experience but does NOT blindly copy the old implementation. It uses the preferred stack to make the product smoother, cleaner, calmer, and more premium.

- Same product identity, same core UX strengths
- Better execution, motion, responsiveness, consistency
- More native macOS quality, less technical debt, less clunky interaction
- No unnecessary visual noise

### Per-Area Strategy

| Area | Decision | Rationale |
|------|----------|-----------|
| AppShell | **Reuse, improve motion** | Shell structure stays. Sidebar transitions, panel handoffs, and status bar updates should be smoother. |
| Splash / Onboarding | **Reuse, improve handoff** | Visual identity stays. Splash→onboarding→main transition should feel seamless, not stepped. |
| PermissionsGate | **Reuse as-is** | Simple, works. |
| HealthPanel | **Reuse, improve loading states** | Drilldown transitions feel abrupt. Loading should be calmer (skeleton, not spinner). |
| LibraryPanel | **Reuse, improve scroll/table** | Scroll feel, row selection, and column resize should feel more native. Virtual scrolling if not already. |
| AccountPanel | **Reuse as-is** | Web API-driven, works. |
| BackupsPanel | **Reuse as-is** | Functional, not a pain point. |
| OrganizePanel (Consolidation) | **Reuse, improve preview UX** | Preview→apply flow should feel calmer. Progress feedback should be smoother. |
| SyncPanel | **Reuse, improve conflict UI** | Conflict resolution should feel more guided, less technical. |
| StoresPanel | **Lightly adapt** | Metadata search will move to Rust-native. Adapter needed when enrichment pipeline lands. |
| SettingsPanel | **Reuse as-is** | Simple invoke calls. |
| FeedbackPanel | **Reuse as-is** | Minimal. |
| PrepPanel | **Reuse as-is** | Minimal. |
| Design tokens / CSS | **Reuse, audit for consistency** | Verify spacing, radius, shadow, and color tokens are consistent across all panels. |
| Tauri window config | **Reuse as-is** | tauri.conf.json stays identical. |
| Frontend invoke calls | **Reuse unchanged** | This IS the migration seam — command names + signatures stay identical. |

### Top 10 Places Alpha Should Be Better Than Current Build

| # | Area | Current Weakness | Alpha Target |
|---|------|-----------------|--------------|
| 1 | Panel transitions | Abrupt swap, no animation | Smooth cross-fade or slide with 150-200ms ease |
| 2 | Health drilldown loading | Flash of empty → data | Skeleton/placeholder that resolves calmly |
| 3 | Library table scroll | Passable but not buttery | Native-feel momentum scroll, 60fps |
| 4 | Startup sequence | Splash → permissions → onboarding → main feels stepped | Seamless flow with minimal jarring cuts |
| 5 | Modal/popover behavior | Functional but boxy | Smoother enter/exit, proper backdrop blur |
| 6 | Toast notifications | Basic | Calmer slide-in, auto-dismiss with progress, swipe-to-dismiss |
| 7 | Consolidation progress | Progress bar with phases | Smoother progress with phase labels that transition calmly |
| 8 | Sidebar selection | Instant highlight swap | Subtle animated indicator that slides between items |
| 9 | Settings clear cache | Button → done, no feedback | Subtle confirmation animation, not just text change |
| 10 | Empty states | Some panels show nothing when empty | Calm, helpful empty states with clear next action |

### What To Carry Forward Exactly

- All invoke command signatures (this is the contract)
- All CSS design tokens and brand colors
- AppShell sidebar structure and navigation model
- Panel component boundaries (one component per panel)
- Auth/entitlements hook architecture
- Toast/Commander/Tooltip component APIs

### What NOT To Carry Forward

- Large monolithic panel files (2000+ lines) — split into sub-components
- Inline styles where CSS classes exist
- Any animation using `translateZ(0)` hacks on non-animation elements
- Any loading state that shows raw "Loading..." text
- Any transition that takes 0ms (instant swap with no ease)

---

## PART 4 — Migration Priority Order

### Step 1: Rust Module Extraction (Foundation) — DONE ✓
- **Status**: COMPLETE — 12 commits, 7 modules extracted
- **Result**: lib.rs 8,908 → 7,249 lines. core/ modules: 1,909 lines.
- Modules: `config`, `rekordbox`, `serato`, `utils`, `waveform`, `anlz`, `backup`

### Step 1b: Bundled SQLCipher for All Rekordbox Access — DONE ✓
- **Status**: COMPLETE — reads AND writes use bundled sqlcipher
- **Result**: Zero external CLI dependency. `find_sqlcipher()` removed.
- All 7 write callsites migrated. `check_sqlcipher_status()` reports bundled.
- XML fallback removed — master.db is the only rekordbox data source.

### Step 2: `clean_track_title()` + Title Cleaning
- **Purpose**: Strip numbering junk from titles while preserving DJ version markers
- **Why now**: Required by metadata recovery spec, pure function, easy to test
- **Areas touched**: `core/utils.rs`
- **Risk**: LOW
- **Acceptance**: Title cleaning produces correct output per spec examples

### Step 3: SQLite Persistence Layer (`core/db.rs`)
- **Purpose**: Extract analysis.db functions from lib.rs, add new tables for fingerprints/enrichment
- **Why now**: Foundation for durable enrichment, audit trails
- **Areas touched**: NEW `core/db.rs`, modify lib.rs to delegate
- **Risk**: LOW-MEDIUM — must migrate existing analysis.db callers
- **Acceptance**: Analysis persistence works, new tables created, data survives restart

### Step 4: Audio Fingerprinting (`core/fingerprint.rs`)
- **Purpose**: Identify tracks when tags are empty/wrong by analyzing audio
- **Why now**: Required for metadata recovery Release 1
- **Areas touched**: NEW `core/fingerprint.rs`, extend `core/db.rs`
- **Risk**: MEDIUM — new dependency (rusty-chromaprint or fpcalc FFI)
- **Acceptance**: Can fingerprint a track and cache the result durably

### Step 5: AcoustID Lookup (`core/acoustid.rs`)
- **Purpose**: Map audio fingerprint → MusicBrainz recording → canonical metadata
- **Why now**: Required for metadata recovery Release 1
- **Areas touched**: NEW `core/acoustid.rs`, extend `core/db.rs`
- **Risk**: LOW — uses existing reqwest, additive
- **Acceptance**: Fingerprint → AcoustID → title/artist with confidence score

### Step 6: Enrichment Pipeline + Derivative Detection (`core/enrichment.rs`)
- **Purpose**: Full metadata recovery pipeline with DJ derivative protection
- **Why now**: The culmination of steps 2–5
- **Areas touched**: NEW `core/enrichment.rs`, extend `core/db.rs`, new Tauri commands
- **Risk**: MEDIUM — behavioral complexity (derivative detection rules)
- **Acceptance**: Suggestions shown, derivatives flagged, explicit apply, audit logged

### Step 7: Remove Python
- **Purpose**: Eliminate dead code now that Rust-native enrichment exists
- **Why now**: Only after steps 4–6 create the Rust replacement
- **Areas touched**: Delete `backend/cadence/`
- **Risk**: LOW — confirmed dead code
- **Acceptance**: App works identically without Python directory

---

## PART 5 — Migration Status & Next Slice

### COMPLETED: Step 1 + 1b (Foundation + Bundled SQLCipher)

Step 1 (module extraction) and Step 1b (bundled sqlcipher for all rekordbox access) are done. 12 commits. This proved the architecture and eliminated the biggest hidden fragility.

### Current Best Next Slice: Step 2 — `clean_track_title()`

**Why this is the best next slice:**

1. **Pure function, zero risk**: No state, no I/O, no database changes
2. **Required by metadata recovery spec**: Beta spec step 2 depends on it
3. **Testable in isolation**: Input/output, no side effects
4. **Small**: ~40 lines in `core/utils.rs`
5. **Proves enrichment readiness**: First piece of the metadata pipeline

After that: Step 3 (`core/db.rs`) → Step 4 (chromaprint) → Step 5 (AcoustID) → Step 6 (enrichment)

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

### What Already Migrated (Steps 1 + 1b — DONE)
- **Rust module extraction**: 7 modules, lib.rs reduced 18%
- **Bundled sqlcipher**: All rekordbox reads AND writes — zero external CLI dependency
- **XML fallback removed**: master.db is the only rekordbox data source
- **Dead CLI helpers removed**: `find_sqlcipher`, `detect_rb_cipher_compat`, `decrypt_master_db`

### What Migrates Next
- **`clean_track_title()`** (Step 2) — title cleaning for metadata recovery
- **`core/db.rs`** (Step 3) — persistence layer with enrichment tables
- **Chromaprint + AcoustID + enrichment** (Steps 4–6) — full metadata pipeline

### What Should Stay Python Until Steps 4–6 Are Done
- `metadata_search.py` — HTTP API clients (dead for desktop, reference for contracts)
- `metadata_analyzer.py` — cross-service scoring (dead for desktop)
- Remove only after Rust-native enrichment pipeline exists

### Foundational Rules (Inherited from Current Build)
1. **Bundled sqlcipher for all rekordbox access** — no external CLI, ever
2. **Backup before every write** to source databases — mandatory, not optional
3. **Explicit, source-aware writes** — user sees what changes in which DB
4. **Calm diagnostics** — errors explain the situation, never blame the user
5. **Self-contained** — Cadence works on any Mac without Homebrew or external tools
6. **No split truth** — one path for reads, one path for writes, same technology

### What Success Looks Like
1. All rekordbox access uses bundled sqlcipher (DONE ✓)
2. All 81 invoke commands work identically (DONE ✓)
3. Frontend is byte-for-byte unchanged (DONE ✓)
4. `cargo check` and `cargo build` pass (DONE ✓)
5. lib.rs continues shrinking as modules are extracted
6. Metadata recovery pipeline built on the clean module foundation
7. Python removed only after Rust replacement is verified

---

## PART 9 — Full Technical Sync from Current Cadence Build (2026-03-24)

Alpha must inherit or exceed every proven win from the main build. This is not documentation — these are implementation requirements.

### 1. Rekordbox DB Access / SQLCipher

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| Bundled sqlcipher reads | DONE | DONE ✓ | None |
| Bundled sqlcipher writes | DONE (7 callsites) | DONE ✓ | None |
| External CLI dependency | Eliminated | Eliminated ✓ | None |
| `find_sqlcipher` removed | DONE | DONE ✓ | None |
| `check_sqlcipher_status` updated | DONE (bundled: true) | DONE ✓ | None |
| Backup-before-write mandatory | Yes | Yes ✓ | None |

**Alpha rule:** Bundled sqlcipher for all rb access. No CLI. No exceptions.

### 2. Rekordbox Analysis Reuse (ANLZ)

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| ANLZ waveform reuse | DONE (load_anlz_waveform) | DONE (core/anlz.rs) ✓ | None |
| ANLZ cue point reading | DONE (load_anlz_data_for_track) | DONE (core/anlz.rs) ✓ | None |
| ANLZ beat grid reading | DONE (parse_pqtz_beats) | DONE (core/anlz.rs) ✓ | None |
| Serato GEOB beat fallback | DONE (load_serato_beats) | DONE (core/anlz.rs) ✓ | None |
| AnalysisDataPath support | DONE | DONE ✓ | None |

**Alpha rule:** Reuse existing DJ ecosystem analysis first. Never recompute when trusted data exists.

### 3. Health Actionability

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| Missing Files: relocate/relink | DONE | EXISTS in lib.rs | Needs module extraction |
| Stale Tracks: relocate/relink | DONE | EXISTS in lib.rs | Needs module extraction |
| Low Quality: remove/relocate | DONE | EXISTS in lib.rs | Needs module extraction |
| Duplicates: review/remove flow | DONE | EXISTS in lib.rs | Needs module extraction |
| Missing Tags → enrichment bridge | DONE (→ Stores/Analyze) | Step 6 (enrichment) | **Gap: not yet built** |
| Source-aware publish (file+rb+sr) | DONE | EXISTS in lib.rs | Needs bundled sqlcipher ✓ |
| Post-apply feedback (per-target) | DONE | EXISTS in lib.rs | Aligned |
| Auto-clear on resolution | Partial | Partial | Same state |

**Alpha rule:** Health is a repair system, not counters. Every issue leads to the smartest safe next action. No split truth between file tags and source DBs.

### 4. Durable Analysis Persistence

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| HealthCounts persist across relaunch | DONE | EXISTS in lib.rs | Needs extraction to core/db.rs (Step 3) |
| health_tracks durable | DONE | EXISTS in lib.rs | Same |
| metadata issues durable | DONE | EXISTS in lib.rs | Same |
| duplicate result durable | DONE | EXISTS in lib.rs | Same |
| Freshness/invalidation guards | DONE (source fingerprint) | EXISTS in lib.rs | Same |
| Clear Cache clears analysis.db | DONE | EXISTS in lib.rs | Same |

**Alpha rule:** Durable persistence is native, not optional. Stale data invalidates safely. Reset clears both in-memory and durable caches.

### 5. Metadata Recovery / Missing Tags

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| is_effectively_empty_title | DONE | EXISTS in lib.rs ✓ | None |
| clean_track_title | Beta spec only | DONE (core/utils.rs) ✓ | **Alpha is ahead** |
| Audio fingerprinting | Beta spec | IN PROGRESS (core/fingerprint.rs) | Being built |
| AcoustID lookup | Beta spec | Not yet | Step 5 |
| Derivative detection | Beta spec | Not yet | Step 6 |
| Enrichment pipeline | Beta spec | Not yet | Step 6 |
| Protected version markers | Beta spec defined | DONE in clean_track_title ✓ | **Alpha is ahead** |

**Alpha rule:** DJ derivative identity is sacred. Edits are not originals. Suggestions are references, not rename truth. Unresolved stays unresolved.

### 6. Serato Safety

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| lofty writes preserve Serato GEOB | Verified | Same lofty version ✓ | None |
| Serato binary format handling | DONE | DONE (core/serato.rs) ✓ | None |

**Alpha rule:** Any tag write must preserve Serato-specific embedded/private data. No regression.

### 7. Account Parity / Desktop-First

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| Device list + deactivate | DONE | EXISTS (AccountPanel.tsx) | Reuses frontend as-is |
| Stripe billing link | DONE | EXISTS | Same |
| Account deletion | DONE | EXISTS | Same |
| Avatar upload/remove | DONE | EXISTS | Same |

**Alpha rule:** Desktop is primary account surface. Web portal is fallback.

### 8. Startup / Shell / UX

| Aspect | Current Build | Alpha Status | Gap |
|---|---|---|---|
| Blank-window fix | DONE | EXISTS | Same |
| Smooth startup | Improved | EXISTS | Alpha should improve further |
| Smooth loading states | Improved | EXISTS | Alpha should improve further (see Top 10 list in PART 3) |
| Duplicate spinner fix | DONE | EXISTS | Same |

**Alpha rule:** Same identity, better execution. See PART 3 UI/UX Migration Standard for the full improvement target list.

### 9. Foundational Product Rules (LOCKED)

These are non-negotiable for Alpha:

1. Bundled sqlcipher for all Rekordbox access — no CLI, no hidden dependency
2. Backup before every source DB write — mandatory
3. Explicit, source-aware writes — user sees what changes where
4. Calm, clear diagnostics — errors explain, never blame
5. Self-contained on any Mac — no Homebrew, no external tools for core functionality
6. No split truth — one technology for reads and writes
7. DB-only Rekordbox — master.db is the single source, no XML
8. DJ derivative identity is sacred — edits are not originals
9. Durable analysis persistence — survives relaunch, invalidates safely
10. Desktop-first account management — web portal is fallback

### Summary: Where Alpha Stands

| Status | Count |
|---|---|
| Fully aligned with current build | 7 of 9 areas |
| Ahead of current build | 1 area (clean_track_title, fingerprint module) |
| Gap: needs extraction but code exists | 1 area (health/persistence → core/db.rs, Step 3) |
| Gap: needs new code | 1 area (enrichment pipeline, Steps 5-6) |

**Alpha's first migration slice does NOT need to change.** Step 2 (clean_track_title) is done. Step 3 (core/db.rs) is the correct next slice — it unlocks enrichment persistence.

---

## PART 10 — ANLZ Override Rules (Proven from Legacy)

Rekordbox ANLZ files come in two variants:
- **DAT** (basic): PCOB cues, PQTZ beat grid
- **EXT** (extended): PCO2 cues (with color + labels), PQT2 beat grid (higher precision), PWV5 waveform

**Override rules (proven, implemented in Alpha):**
1. **PCO2 overrides PCOB** — PCO2 carries richer cue data (color, label, extended details)
2. **PQT2 overrides PQTZ** — PQT2 is the higher-precision beat-grid source
3. **Waveform presence** comes from PWV3/PWV4/PWV5 sections in EXT

**Implementation status in Alpha:**
- `core/anlz.rs`: `parse_pco2_cues()` and `parse_pqt2_beats()` implemented
- `lib.rs`: `load_anlz_data_for_track()` wires the override logic
- Imports fixed (the legacy build stopped at a missing-import compile error — Alpha already resolved this)

This is not a future task — it's done.
