# Alpha 0.8.0 — Verified State & Next Steps

## Current Branch State

- **Branch:** `alpha/0.8.0` (9 commits)
- **lib.rs:** 8,908 → 7,316 lines (-17.9%, -1,592 lines)
- **Modules:** 7 clean modules in `core/` totaling 1,909 lines
- **Build:** `cargo check` passes with only 4 dead-code warnings in modules
- **Frontend:** Zero changes, all 81 invoke commands work
- **Key wins:** Bundled sqlcipher, XML fallback removed, clean domain modules

## Alignment with Beta Metadata Recovery Spec

### Already Done in Alpha — Supports Beta Directly

| Beta Spec Item | Alpha Status | Notes |
|---|---|---|
| `is_effectively_empty_title()` | EXISTS in lib.rs | Same function, both versions |
| `symphonia` audio decoding | EXISTS (`core/waveform.rs`) | Reusable for chromaprint |
| `rusqlite` with bundled-sqlcipher | DONE | In-process DB access, no CLI for reads |
| DB-only rekordbox path | DONE | XML fallback removed |
| Analysis persistence (analysis.db) | EXISTS in lib.rs | Ready for new tables |
| `publish_tags_to_serato` | EXISTS in lib.rs | Ready for enrichment wiring |
| `publish_tags_to_rekordbox` | EXISTS in lib.rs | Uses CLI sqlcipher (write path) |
| `batch_write_tags` (lofty) | EXISTS in lib.rs | Ready for enrichment wiring |
| Backup before writes | DONE (`core/backup.rs`) | `backup_serato`, `backup_rekordbox` |
| Serato binary parsing | DONE (`core/serato.rs`) | Clean module |
| ANLZ parser (cues, beats, waveforms) | DONE (`core/anlz.rs`) | Clean module |

### Needs to Be Built for Beta Spec (in Alpha module structure)

| # | Beta Item | Where It Goes in Alpha | New Module? | Effort |
|---|---|---|---|---|
| 1 | `clean_track_title()` | `core/utils.rs` | No — extends existing | ~40 lines |
| 2 | Chromaprint fingerprint gen | NEW `core/fingerprint.rs` | Yes | ~100 lines + crate |
| 3 | `audio_fingerprints` table | NEW `core/db.rs` or extend analysis.db | Yes | ~50 lines |
| 4 | AcoustID HTTP lookup | NEW `core/acoustid.rs` | Yes | ~80 lines |
| 5 | `acoustid_results` table | Extend `core/db.rs` | No | ~30 lines |
| 6 | Derivative detection | `core/utils.rs` or `core/enrichment.rs` | Maybe | ~40 lines |
| 7 | `enrichment_suggestions` table | Extend `core/db.rs` | No | ~60 lines |
| 8 | Enrichment apply pipeline | NEW `core/enrichment.rs` | Yes | ~80 lines |
| 9 | `applied_enrichments` audit | Extend `core/db.rs` | No | ~20 lines |
| 10 | New Tauri commands (5) | lib.rs command handlers | No | ~50 lines |

### Where the Write Paths Need Work

The beta spec's Section 2.5 (Publish Enriched Tags) relies on:
1. `batch_write_tags` — uses lofty, works as-is
2. `publish_tags_to_serato` — uses Serato binary manipulation, works as-is
3. `publish_tags_to_rekordbox` — **uses CLI sqlcipher** (not bundled)

**Decision needed:** Should Alpha migrate the rekordbox write path to bundled sqlcipher too?

**Recommendation:** YES, but as a separate step. The read path is done. The write path
uses inline SQL via the CLI tool — migrating it to rusqlite with bundled-sqlcipher
would eliminate the last external dependency. This is the highest-priority next step.

## Corrected Next Steps (Priority Order)

### Step 1: Migrate rekordbox WRITE path to bundled sqlcipher
- **Why:** Eliminates last external dependency, makes write path work on any machine
- **Risk:** HIGH — writes to encrypted master.db are safety-critical
- **Approach:** Use `open_rb_master_db_readonly()` pattern but with `SQLITE_OPEN_READ_WRITE`
- **Safety:** Preview-first, backup-before-write, verify-after-write
- **Tests needed:** Write a field, re-read, verify

### Step 2: Add `clean_track_title()` to core/utils.rs
- **Why:** Required by beta spec, pure function, easy to test
- **Risk:** LOW
- **This is beta spec item #2**

### Step 3: Create `core/db.rs` — unified persistence layer
- **Why:** New tables (fingerprints, acoustid, enrichment) need a proper DB module
- **Move:** analysis_db_path, init_analysis_db, save/load functions from lib.rs → core/db.rs
- **Add:** New table schemas from beta spec

### Step 4: Add chromaprint fingerprint generation
- **Why:** Required for audio identification when tags are empty/wrong
- **New crate:** `rusty-chromaprint` (pure Rust) or FFI to `fpcalc`
- **New module:** `core/fingerprint.rs`
- **Reuses:** symphonia PCM decoding from `core/waveform.rs`

### Step 5: Add AcoustID lookup
- **Why:** Maps fingerprint → MusicBrainz recording → canonical metadata
- **New module:** `core/acoustid.rs`
- **Uses:** `reqwest` (already in Cargo.toml)

### Step 6: Derivative detection + enrichment pipeline
- **Why:** DJ edits/remixes must not be renamed to originals
- **New module:** `core/enrichment.rs`
- **Critical behavioral rule** from beta spec Section 3

## Risk Assessment of Current Alpha Code

### No broken code found. Specific verification:

1. **`open_rb_master_db_readonly()`** — correctly implements SC3/SC4 auto-detection
   with proper connection teardown between attempts. Verified against your
   master.db (21,845 tracks, SC4 format).

2. **Serato module** — exact byte-for-byte copy of original functions. All callers
   in lib.rs reference the module through `use` imports. No behavioral change.

3. **Waveform module** — exact copy of `analyze_waveform_sync`. The command handler
   in lib.rs correctly chains: cache → ANLZ → FFT fallback.

4. **Backup module** — exact copy. All callers work through imports.

5. **Config module** — PathConfig cache with mutex, validate_file_path, rb_dir/serato_dir
   all exact copies. PATH_CONFIG_CACHE lives in the module (correct — it's module-scoped state).

6. **ANLZ module** — exact copy of all parsers. State-dependent functions
   (`load_anlz_data_for_track`, `load_anlz_waveform`) correctly remain in lib.rs
   where they can access `RB_DATA_CACHE`.

### One pattern to watch: The write paths

The rekordbox write functions in lib.rs (`publish_tags_to_rekordbox`,
`remove_rekordbox_track_refs_inner`, `resolve_sync_conflict`, `consolidation_execute`)
still use `find_sqlcipher()` → CLI invocation pattern. This works IF sqlcipher is
installed via Homebrew. On machines without it, writes will fail silently.

**Recommendation:** Step 1 above (migrate writes to bundled sqlcipher) is the most
important remaining infrastructure work. Everything else (fingerprinting, enrichment)
builds on top of a solid read/write foundation.
