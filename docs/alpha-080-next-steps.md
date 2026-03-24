# Alpha 0.8.0 — Verified State & Next Steps

## Current Branch State (updated 2026-03-24)

- **Branch:** `alpha/0.8.0` (12 commits)
- **lib.rs:** 8,908 → ~7,220 lines (-19%, -1,688 lines)
- **Modules:** 7 clean modules in `core/` totaling 1,909 lines
- **Build:** `cargo check` passes with only 4 dead-code warnings (all in modules, reference code)
- **Frontend:** Zero changes, all 81 invoke commands work
- **Rekordbox:** ALL reads AND writes use bundled sqlcipher. Zero external CLI dependency.
- **Dead code removed:** `find_sqlcipher`, `detect_rb_cipher_compat`, `decrypt_master_db`, `generate_updated_rekordbox_xml`

## What's Done

| Step | Status | What |
|---|---|---|
| 1 | DONE ✓ | Module extraction (7 modules, lib.rs reduced 19%) |
| 1b | DONE ✓ | Bundled sqlcipher for all rb reads AND writes |
| 1c | DONE ✓ | XML fallback removed, dead CLI helpers removed |

## Alignment with Beta Metadata Recovery Spec

| Beta Spec Item | Alpha Status | Notes |
|---|---|---|
| `is_effectively_empty_title()` | EXISTS | Same function, both versions |
| `symphonia` audio decoding | EXISTS (`core/waveform.rs`) | Reusable for chromaprint |
| `rusqlite` with bundled-sqlcipher | **DONE — reads AND writes** | Zero external CLI |
| DB-only rekordbox path | DONE | XML fallback removed |
| Analysis persistence (analysis.db) | EXISTS in lib.rs | Ready for new tables |
| `publish_tags_to_serato` | EXISTS in lib.rs | Ready for enrichment wiring |
| `publish_tags_to_rekordbox` | **DONE — bundled sqlcipher** | No longer uses CLI |
| `batch_write_tags` (lofty) | EXISTS in lib.rs | Ready for enrichment wiring |
| Backup before writes | DONE (`core/backup.rs`) | `backup_serato`, `backup_rekordbox` |
| Serato binary parsing | DONE (`core/serato.rs`) | Clean module |
| ANLZ parser (cues, beats, waveforms) | DONE (`core/anlz.rs`) | Clean module |

## Next Steps (Priority Order)

### Step 2: `clean_track_title()` → `core/utils.rs`
- **Why:** Required by metadata recovery spec, pure function, easy to test
- **Risk:** LOW — ~40 lines, no state, no I/O

### Step 3: `core/db.rs` — unified persistence layer
- **Why:** New tables (fingerprints, acoustid, enrichment) need a proper DB module
- **Move:** analysis_db_path, init_analysis_db, save/load functions from lib.rs
- **Add:** New table schemas from beta spec

### Step 4: Chromaprint fingerprint generation → `core/fingerprint.rs`
- **Status:** Module exists, compiles, rusty-chromaprint crate added
- **Reuses:** symphonia PCM decoding from `core/waveform.rs`
- **Gate:** Module is architecturally ready. Do NOT build Tauri commands or UI wiring until the main Cadence build proves the correct safety behavior for fingerprint → enrichment flow.

### Steps 5–6: AcoustID lookup + Enrichment pipeline — GATED
- **Gate:** Do NOT implement until the main Cadence build establishes the proven-safe approach for:
  - AcoustID lookup flow and error handling
  - derivative detection rules and confidence gates
  - candidate-reference vs rename-truth behavior
  - per-target apply (file tags, rb DB, sr DB) safety
- **Why the gate:** Alpha should learn from the main build's safety decisions, not fork into a separate product path. Architecture stays ready, product behavior waits for proof.
- **What Alpha CAN do now:** Define interfaces/contracts, ensure core/db.rs schema supports it, keep module structure clean

### Step 7: Remove Python
- **Why:** Dead code, Rust replacement complete
- **Only after:** Steps 4–6 verified

## Foundational Rules (from this session)

1. **Bundled sqlcipher for all rekordbox access** — no external CLI, no hidden dependency
2. **Backup before every write** — mandatory, not optional
3. **Explicit, source-aware writes** — user sees what changes where
4. **Calm diagnostics** — errors explain, never blame
5. **Self-contained** — works on any Mac without Homebrew
6. **No split truth** — one technology for reads and writes
7. **DB-only** — rekordbox master.db is the single source, no XML fallback
