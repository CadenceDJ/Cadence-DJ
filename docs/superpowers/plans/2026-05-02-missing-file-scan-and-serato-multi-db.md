# Missing-File Scan Permissions + Serato Multi-Database Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stop the per-song TCC permission cascade in Locate by adding an upfront onboarding step + Info.plist usage strings, and fix Serato undercount by auto-discovering external `_Serato_` databases with volume-root-relative `pfil` decoding.

**Architecture:** Two independent Rust modules added behind one Tauri build. (1) New `core/permissions.rs` exposes `prime_filesystem_access()` which walks 4 sentinel paths in order to trigger TCC dialogs once each. Onboarding gets a new step that calls it; HealthPanel gets a one-shot pre-Locate modal that calls it for users who skipped onboarding. (2) `core/serato.rs` gains `discover_serato_databases()` and `decode_pfil_path()` plus a `SeratoDb` value type; `parse_serato_main_db` migrates from `&str` to `&SeratoDb`. `collect_all_health_tracks` loops over all discovered DBs. `tauri.conf.json` gets four `NS*UsageDescription` Info.plist keys so the OS dialogs use Cadence-authored copy.

**Tech Stack:** Rust (Tauri 2), `walkdir`, `rstest`, `serde`, `tokio` blocking pool. Frontend: React/TypeScript, Vitest. Tooling: `cargo fmt`, `cargo clippy -- -D warnings`, `cargo llvm-cov`, `tsc --noEmit`.

**Spec:** `docs/superpowers/specs/2026-05-02-missing-file-scan-and-serato-multi-db-design.md` (commit `2ff9c8a`).

---

## File Structure

### Files to create

| Path | Responsibility |
|------|----------------|
| `src-tauri/src/core/permissions.rs` | One Tauri command (`prime_filesystem_access`) + `ScopeStatus` type. Walks 4 sentinel paths to surface TCC dialogs. Knows nothing about Serato or rekordbox. |
| `src/components/PermissionPrimer.tsx` | Reusable component used by both Onboarding and the in-app modal. Renders 4-row status list, calls `invoke('prime_filesystem_access')`, exposes `onComplete(allGranted: boolean)` callback. |
| `tests/permission-primer.test.tsx` | Vitest tests for the component. |

### Files to modify

| Path | Change |
|------|--------|
| `src-tauri/src/core/serato.rs` | Add `SeratoDb` struct, `discover_serato_databases`, `decode_pfil_path`. Change `parse_serato_main_db` signature to take `&SeratoDb`. Add unit tests. |
| `src-tauri/src/core/mod.rs` (or wherever modules are declared) | Register `permissions` module. |
| `src-tauri/src/lib.rs` | Migrate 5 call sites of `parse_serato_main_db`. Update `collect_all_health_tracks` to loop over `discover_serato_databases`. Register `prime_filesystem_access` in `invoke_handler`. |
| `src-tauri/tauri.conf.json` | Add `bundle.macOS.infoPlist` with 4 NS*UsageDescription keys. |
| `src/Onboarding.tsx` | Insert new "Grant access" step before the scan card. Uses `PermissionPrimer`. |
| `src/panels/HealthPanel.tsx` | Add pre-Locate gate in `handleScanForFile` using `sessionStorage.cadence_fs_primed`. Render `PermissionPrimer` modal when not primed. |

### Files NOT to touch

- `src-tauri/Cadence.entitlements` — no entitlement changes (sandbox stays off; usage strings are the lever).
- `core/serato.rs` writers (`update_serato_paths`, `rewrite_serato_paths`, `remove_otrk_blocks`) — boot-DB-only writes are out of scope per spec.
- `collect_serato_paths` (`lib.rs:3691`) — affects only Library panel `in_serato` flag, deliberately not migrated.

---

## Task 1: Add `SeratoDb` type and `decode_pfil_path` helper

**Files:**
- Modify: `src-tauri/src/core/serato.rs` (add struct + helper at top of file, near existing `TopTrack` definition around line 11)

- [ ] **Step 1: Write the failing tests**

Add to `src-tauri/src/core/serato.rs` (at the bottom of the file):

```rust
#[cfg(test)]
mod pfil_decode_tests {
    use super::*;
    use rstest::rstest;
    use std::path::{Path, PathBuf};

    #[rstest]
    #[case("Users/dj/Music/song.mp3", "/", "/Users/dj/Music/song.mp3")]
    #[case("Music/song.mp3", "/Volumes/GIGS", "/Volumes/GIGS/Music/song.mp3")]
    #[case("/already/absolute.mp3", "/Volumes/GIGS", "/already/absolute.mp3")]
    fn decodes_pfil_relative_to_volume_root(
        #[case] raw: &str,
        #[case] root: &str,
        #[case] expected: &str,
    ) {
        let result = decode_pfil_path(raw, Path::new(root));
        assert_eq!(result, PathBuf::from(expected));
    }

    #[test]
    fn empty_pfil_with_root_slash_produces_root() {
        let result = decode_pfil_path("", Path::new("/"));
        assert_eq!(result, PathBuf::from("/"));
    }
}
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd src-tauri && cargo test -p cadence_lib --lib pfil_decode_tests
```

Expected: FAIL with `cannot find function 'decode_pfil_path'` and `cannot find type 'SeratoDb'` (the type is needed because the rest of the plan adds it; we add both together to avoid two failing-test cycles for tightly coupled changes).

- [ ] **Step 3: Add `SeratoDb` struct and `decode_pfil_path`**

Add near the top of `src-tauri/src/core/serato.rs` (just below the `use` block, before `TopTrack`):

```rust
use std::path::{Path, PathBuf};

/// Locator for a single Serato `database V2` file plus the volume root
/// its `pfil` paths are relative to.
///
/// Boot Serato DB lives at `~/Music/_Serato_/database V2` and stores paths
/// like `Users/dj/Music/song.mp3` (no leading slash), relative to `/`.
/// External-drive Serato DBs live at `/Volumes/<DRIVE>/_Serato_/database V2`
/// and store paths like `Music/song.mp3`, relative to `/Volumes/<DRIVE>`.
#[derive(Debug, Clone)]
pub struct SeratoDb {
    pub db_path: PathBuf,
    pub volume_root: PathBuf,
}

/// Resolve a raw `pfil` byte-decoded string into an absolute path,
/// relative to the database's volume root. If the raw path is already
/// absolute (rare but defensive), return it unchanged.
pub fn decode_pfil_path(raw: &str, volume_root: &Path) -> PathBuf {
    if raw.starts_with('/') {
        PathBuf::from(raw)
    } else {
        volume_root.join(raw)
    }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd src-tauri && cargo test -p cadence_lib --lib pfil_decode_tests
```

Expected: 4 tests pass.

- [ ] **Step 5: Run cargo fmt + clippy**

```bash
cd src-tauri && cargo fmt && cargo clippy --lib -- -D warnings
```

Expected: clean exit.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/core/serato.rs
git commit -m "feat(serato): add SeratoDb + decode_pfil_path helper"
```

---

## Task 2: Migrate `parse_serato_main_db` to take `&SeratoDb`

**Files:**
- Modify: `src-tauri/src/core/serato.rs` (function at line 51)
- Modify: `src-tauri/src/lib.rs` (5 call sites: 362, 952, 1319, 1733, 3693)

- [ ] **Step 1: Write a test for the new signature**

Append to the `pfil_decode_tests` module in `src-tauri/src/core/serato.rs`:

```rust
#[cfg(test)]
mod parse_main_db_volume_root_tests {
    use super::*;
    use std::path::PathBuf;
    use tempfile::tempdir;

    fn write_minimal_db_with_one_track(path: &std::path::Path, pfil_bytes: &[u8]) {
        // Build a single-otrk DB: "otrk" + len(u32 BE) + ("pfil" + len + pfil_bytes)
        let inner_tag = b"pfil";
        let inner_len = (pfil_bytes.len() as u32).to_be_bytes();
        let mut inner = Vec::new();
        inner.extend_from_slice(inner_tag);
        inner.extend_from_slice(&inner_len);
        inner.extend_from_slice(pfil_bytes);

        let outer_len = (inner.len() as u32).to_be_bytes();
        let mut data = Vec::new();
        data.extend_from_slice(b"otrk");
        data.extend_from_slice(&outer_len);
        data.extend_from_slice(&inner);

        std::fs::write(path, data).unwrap();
    }

    fn utf16be(s: &str) -> Vec<u8> {
        s.encode_utf16().flat_map(|u| u.to_be_bytes()).collect()
    }

    #[test]
    fn parses_paths_with_external_volume_root() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("database V2");
        let pfil = utf16be("Music/song.mp3");
        write_minimal_db_with_one_track(&db_path, &pfil);

        let db = SeratoDb {
            db_path: db_path.clone(),
            volume_root: PathBuf::from("/Volumes/GIGS"),
        };
        let map = parse_serato_main_db(&db);
        assert_eq!(map.len(), 1);
        let (key, _) = map.iter().next().unwrap();
        assert_eq!(key, "/Volumes/GIGS/Music/song.mp3");
    }

    #[test]
    fn parses_paths_with_boot_volume_root() {
        let dir = tempdir().unwrap();
        let db_path = dir.path().join("database V2");
        let pfil = utf16be("Users/dj/Music/song.mp3");
        write_minimal_db_with_one_track(&db_path, &pfil);

        let db = SeratoDb {
            db_path: db_path.clone(),
            volume_root: PathBuf::from("/"),
        };
        let map = parse_serato_main_db(&db);
        assert_eq!(map.len(), 1);
        let (key, _) = map.iter().next().unwrap();
        assert_eq!(key, "/Users/dj/Music/song.mp3");
    }
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd src-tauri && cargo test -p cadence_lib --lib parse_main_db_volume_root_tests
```

Expected: COMPILE FAIL — `parse_serato_main_db` takes `&str`, not `&SeratoDb`.

- [ ] **Step 3: Update `parse_serato_main_db` signature**

In `src-tauri/src/core/serato.rs`, change line 51 and update the body:

```rust
pub fn parse_serato_main_db(db: &SeratoDb) -> HashMap<String, TopTrack> {
    let data = match std::fs::read(&db.db_path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read database at {}: {}", db.db_path.display(), e);
            return HashMap::new();
        }
    };
    // ... existing parsing loop unchanged ...
```

Then locate the `pfil` decode block (lines 96–101) and replace:

```rust
                b"pfil" => {
                    let raw = decode_utf16be(val);
                    file = decode_pfil_path(&raw, &db.volume_root)
                        .to_string_lossy()
                        .into_owned();
                }
```

(Removing the old `if !fp.starts_with('/') { fp.insert(0, '/'); }` block — `decode_pfil_path` owns that logic now.)

- [ ] **Step 4: Migrate call site 1 of 5 — `lib.rs:362`**

In `src-tauri/src/lib.rs` near line 360, the call is:

```rust
let db_path = format!("{}/database V2", serato_dir(&home));
let mut track_map = parse_serato_main_db(&db_path);
```

Replace with:

```rust
let db_path = std::path::PathBuf::from(format!("{}/database V2", serato_dir(&home)));
let db = core::serato::SeratoDb { db_path, volume_root: std::path::PathBuf::from("/") };
let mut track_map = parse_serato_main_db(&db);
```

- [ ] **Step 5: Migrate call sites 2–5**

Same transformation at lines 952, 1319, 1733, 3693. Each uses a local variable `serato_db` (string) — replace each call:

```rust
// Before:
let track_map = parse_serato_main_db(&serato_db);

// After:
let db = core::serato::SeratoDb {
    db_path: std::path::PathBuf::from(&serato_db),
    volume_root: std::path::PathBuf::from("/"),
};
let track_map = parse_serato_main_db(&db);
```

For line 3693 the local is `db_path` instead of `serato_db`; same pattern.

- [ ] **Step 6: Run all Serato tests**

```bash
cd src-tauri && cargo test -p cadence_lib --lib serato
```

Expected: all pass, including the two new `parse_main_db_volume_root_tests`.

- [ ] **Step 7: Run full cargo build + clippy**

```bash
cd src-tauri && cargo build --lib && cargo clippy --lib -- -D warnings
```

Expected: clean.

- [ ] **Step 8: Add `tempfile` to dev-dependencies if missing**

```bash
cd src-tauri && grep -A3 'dev-dependencies' Cargo.toml | grep -q tempfile || cargo add --dev tempfile
```

Expected: either no-op or adds `tempfile` to `[dev-dependencies]`. Re-run Step 6 if added.

- [ ] **Step 9: Commit**

```bash
git add src-tauri/src/core/serato.rs src-tauri/src/lib.rs src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "refactor(serato): parse_serato_main_db takes &SeratoDb with volume root"
```

---

## Task 3: Add `discover_serato_databases`

**Files:**
- Modify: `src-tauri/src/core/serato.rs` (new public function)

- [ ] **Step 1: Write the failing tests**

Append to `src-tauri/src/core/serato.rs`:

```rust
#[cfg(test)]
mod discover_db_tests {
    use super::*;
    use std::path::PathBuf;
    use tempfile::tempdir;

    fn make_fake_db(parent: &std::path::Path) {
        let serato_dir = parent.join("_Serato_");
        std::fs::create_dir_all(&serato_dir).unwrap();
        std::fs::write(serato_dir.join("database V2"), b"otrk\x00\x00\x00\x00").unwrap();
    }

    #[test]
    fn finds_boot_db_when_present() {
        let home_dir = tempdir().unwrap();
        let volumes_dir = tempdir().unwrap();
        let music = home_dir.path().join("Music");
        std::fs::create_dir_all(&music).unwrap();
        make_fake_db(&music);

        let dbs = discover_serato_databases_in(
            home_dir.path().to_str().unwrap(),
            volumes_dir.path(),
        );
        assert_eq!(dbs.len(), 1);
        assert_eq!(dbs[0].volume_root, PathBuf::from("/"));
        assert!(dbs[0].db_path.ends_with("Music/_Serato_/database V2"));
    }

    #[test]
    fn ignores_volumes_without_serato_folder() {
        let home_dir = tempdir().unwrap();
        let volumes_dir = tempdir().unwrap();
        std::fs::create_dir_all(volumes_dir.path().join("PlainDrive")).unwrap();

        let dbs = discover_serato_databases_in(
            home_dir.path().to_str().unwrap(),
            volumes_dir.path(),
        );
        assert!(dbs.is_empty());
    }

    #[test]
    fn finds_multiple_external_dbs() {
        let home_dir = tempdir().unwrap();
        let volumes_dir = tempdir().unwrap();
        let drive_a = volumes_dir.path().join("DriveA");
        let drive_b = volumes_dir.path().join("DriveB");
        std::fs::create_dir_all(&drive_a).unwrap();
        std::fs::create_dir_all(&drive_b).unwrap();
        make_fake_db(&drive_a);
        make_fake_db(&drive_b);

        let mut dbs = discover_serato_databases_in(
            home_dir.path().to_str().unwrap(),
            volumes_dir.path(),
        );
        dbs.sort_by(|a, b| a.volume_root.cmp(&b.volume_root));
        assert_eq!(dbs.len(), 2);
        assert_eq!(dbs[0].volume_root, drive_a);
        assert_eq!(dbs[1].volume_root, drive_b);
    }

    #[test]
    fn returns_empty_when_no_db_anywhere() {
        let home_dir = tempdir().unwrap();
        let volumes_dir = tempdir().unwrap();
        let dbs = discover_serato_databases_in(
            home_dir.path().to_str().unwrap(),
            volumes_dir.path(),
        );
        assert!(dbs.is_empty());
    }

    #[test]
    fn finds_boot_and_externals_together() {
        let home_dir = tempdir().unwrap();
        let volumes_dir = tempdir().unwrap();
        let music = home_dir.path().join("Music");
        std::fs::create_dir_all(&music).unwrap();
        make_fake_db(&music);
        let drive_a = volumes_dir.path().join("DriveA");
        std::fs::create_dir_all(&drive_a).unwrap();
        make_fake_db(&drive_a);

        let dbs = discover_serato_databases_in(
            home_dir.path().to_str().unwrap(),
            volumes_dir.path(),
        );
        assert_eq!(dbs.len(), 2);
    }
}
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd src-tauri && cargo test -p cadence_lib --lib discover_db_tests
```

Expected: COMPILE FAIL — `discover_serato_databases_in` not found.

- [ ] **Step 3: Implement the function**

Add to `src-tauri/src/core/serato.rs` (just below `decode_pfil_path`):

```rust
/// Find every `_Serato_/database V2` reachable on the system: the boot-volume
/// library at `~/Music/_Serato_` plus one entry per connected external drive
/// at `/Volumes/<DRIVE>/_Serato_`. Disconnected drives are absent from the
/// result.
pub fn discover_serato_databases(home: &str) -> Vec<SeratoDb> {
    discover_serato_databases_in(home, std::path::Path::new("/Volumes"))
}

/// Test-only sibling: inject a custom volumes-root so tests don't depend on
/// the host filesystem.
pub fn discover_serato_databases_in(home: &str, volumes_root: &std::path::Path) -> Vec<SeratoDb> {
    let mut dbs = Vec::new();

    let boot = PathBuf::from(home).join("Music/_Serato_/database V2");
    if boot.exists() {
        dbs.push(SeratoDb {
            db_path: boot,
            volume_root: PathBuf::from("/"),
        });
    }

    if let Ok(entries) = std::fs::read_dir(volumes_root) {
        for entry in entries.flatten() {
            let vol = entry.path();
            let candidate = vol.join("_Serato_/database V2");
            if candidate.exists() {
                dbs.push(SeratoDb {
                    db_path: candidate,
                    volume_root: vol,
                });
            }
        }
    }

    dbs
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd src-tauri && cargo test -p cadence_lib --lib discover_db_tests
```

Expected: 5 tests pass.

- [ ] **Step 5: cargo fmt + clippy**

```bash
cd src-tauri && cargo fmt && cargo clippy --lib -- -D warnings
```

Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/core/serato.rs
git commit -m "feat(serato): discover_serato_databases auto-finds external drive libraries"
```

---

## Task 4: Wire multi-DB discovery into `collect_all_health_tracks`

**Files:**
- Modify: `src-tauri/src/lib.rs` (the Serato block at lines 1316–1345)

- [ ] **Step 1: Write a regression test asserting boot-only behavior is unchanged**

Add to `src-tauri/src/lib.rs` (in the existing `#[cfg(test)] mod tests` block, or create one if absent):

```rust
#[test]
fn collect_all_health_tracks_boot_only_path_still_works() {
    // Regression guard: when only ~/Music/_Serato_ exists (no /Volumes/* dbs),
    // collect_all_health_tracks must still produce the same Serato tracks as
    // the pre-multi-DB code path. We rely on the in-memory cache being clear
    // and the rekordbox path being None so only Serato contributes.
    //
    // This is a smoke test — full integration is covered by the Serato unit
    // tests for parse_serato_main_db. Here we just assert the function is
    // callable and returns a Vec without panicking.
    let _ = collect_all_health_tracks();
}
```

- [ ] **Step 2: Run test**

```bash
cd src-tauri && cargo test -p cadence_lib --lib collect_all_health_tracks_boot_only_path_still_works
```

Expected: PASS (function already exists; this is the baseline before the change).

- [ ] **Step 3: Update `collect_all_health_tracks`**

Locate the Serato block in `src-tauri/src/lib.rs` (currently lines 1316–1345). Replace:

```rust
    // serato — enrich with play counts from session files
    let serato_db = format!("{}/database V2", serato_dir(&home));
    if std::path::Path::new(&serato_db).exists() {
        let track_map = parse_serato_main_db(&serato_db);
        let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
        let play_counts = if std::path::Path::new(&sessions_dir).exists() {
            count_serato_plays(&sessions_dir)
        } else {
            HashMap::new()
        };
        for (fp, t) in &track_map {
            let norm_fp = normalize_path(fp);
            let pc = play_counts.get(&norm_fp).copied().unwrap_or(0);
            all.push(HealthTrack {
                title: t.title.clone(), artist: t.artist.clone(),
                genre: String::new(), bpm: t.bpm.clone(), key: t.key.clone(),
                bitrate: None, file_path: fp.clone(), source: "serato".into(),
                missing_fields: Vec::new(),
                play_count: Some(pc),
                date_added: std::fs::metadata(fp).ok()
                    .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                    .map(|t| {
                        let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(t).naive_utc();
                        dt.format("%Y-%m-%d").to_string()
                    }),
                cleaned_title: None,
                flagged: false,
            });
        }
    }
```

With:

```rust
    // serato — enrich with play counts from session files. Walks the boot
    // _Serato_ database plus every connected drive's _Serato_ database.
    // Disconnected drives are simply absent (not marked as missing).
    let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
    let play_counts = if std::path::Path::new(&sessions_dir).exists() {
        count_serato_plays(&sessions_dir)
    } else {
        HashMap::new()
    };
    for db in core::serato::discover_serato_databases(&home) {
        let track_map = parse_serato_main_db(&db);
        for (fp, t) in &track_map {
            let norm_fp = normalize_path(fp);
            let pc = play_counts.get(&norm_fp).copied().unwrap_or(0);
            all.push(HealthTrack {
                title: t.title.clone(), artist: t.artist.clone(),
                genre: String::new(), bpm: t.bpm.clone(), key: t.key.clone(),
                bitrate: None, file_path: fp.clone(), source: "serato".into(),
                missing_fields: Vec::new(),
                play_count: Some(pc),
                date_added: std::fs::metadata(fp).ok()
                    .and_then(|m| m.created().ok().or_else(|| m.modified().ok()))
                    .map(|t| {
                        let dt: chrono::NaiveDateTime = chrono::DateTime::<chrono::Utc>::from(t).naive_utc();
                        dt.format("%Y-%m-%d").to_string()
                    }),
                cleaned_title: None,
                flagged: false,
            });
        }
    }
```

After this replacement, `collect_all_health_tracks` should contain exactly **one** call to `parse_serato_main_db`, inside the new `for db in core::serato::discover_serato_databases(&home)` loop. Task 2 also migrated this site (when its loop body still called `parse_serato_main_db` once); the replacement above supersedes that migration. Verify by `grep -n "parse_serato_main_db" src-tauri/src/lib.rs` — there should be 4 call sites in `lib.rs` total (lines around the original 362, 952, 1733, 3693, plus this one), each constructing a `SeratoDb` with `volume_root: PathBuf::from("/")` except the multi-DB loop which uses each DB's own `volume_root`.

- [ ] **Step 4: Re-run the regression test + the full Serato test suite**

```bash
cd src-tauri && cargo test -p cadence_lib --lib
```

Expected: all tests pass (the existing 539 baseline + new ones from Tasks 1–3).

- [ ] **Step 5: clippy**

```bash
cd src-tauri && cargo clippy --lib -- -D warnings
```

Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/lib.rs
git commit -m "feat(health): collect_all_health_tracks scans every connected Serato library"
```

---

## Task 5: Add `core/permissions.rs` with `prime_filesystem_access` Tauri command

**Files:**
- Create: `src-tauri/src/core/permissions.rs`
- Modify: `src-tauri/src/core/mod.rs` (or `lib.rs` `mod core { ... }` block — register module)

- [ ] **Step 1: Locate the core module declaration**

```bash
grep -n "pub mod " /Users/nadim/Projects/cadence/dj/src-tauri/src/core/mod.rs 2>/dev/null || grep -n "mod core" /Users/nadim/Projects/cadence/dj/src-tauri/src/lib.rs | head -5
```

Note the file path and existing `pub mod` lines. The new module declaration goes alongside them.

- [ ] **Step 2: Write the failing test**

Create `src-tauri/src/core/permissions.rs`:

```rust
//! Filesystem-access priming for macOS TCC.
//!
//! When Cadence runs under hardened runtime without the sandbox, macOS shows
//! TCC dialogs the first time the app reads a protected location (Music,
//! Downloads, Desktop, Removable Volumes). `prime_filesystem_access` walks
//! one sentinel path per scope so the user sees all four dialogs in one
//! batch — typically during onboarding — instead of mid-task.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeStatus {
    pub scope: &'static str,
    pub granted: bool,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn prime_filesystem_access() -> Vec<ScopeStatus> {
    tokio::task::spawn_blocking(|| {
        let home = std::env::var("HOME").unwrap_or_default();
        let scopes: [(&'static str, String); 4] = [
            ("music", format!("{}/Music", home)),
            ("downloads", format!("{}/Downloads", home)),
            ("desktop", format!("{}/Desktop", home)),
            ("volumes", "/Volumes".to_string()),
        ];

        scopes
            .iter()
            .map(|(scope, path)| match std::fs::read_dir(path) {
                Ok(_) => ScopeStatus {
                    scope,
                    granted: true,
                    error: None,
                },
                Err(e) => ScopeStatus {
                    scope,
                    granted: false,
                    error: Some(e.to_string()),
                },
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn returns_one_entry_per_scope() {
        let result = prime_filesystem_access().await;
        assert_eq!(result.len(), 4);
        let scopes: Vec<&str> = result.iter().map(|s| s.scope).collect();
        assert_eq!(scopes, ["music", "downloads", "desktop", "volumes"]);
    }

    #[tokio::test]
    async fn never_panics_on_missing_paths() {
        // Even on a CI runner without ~/Music, the call must not panic.
        // The granted flag will reflect read_dir's actual result; we only
        // assert that the call returns at all.
        let _ = prime_filesystem_access().await;
    }
}
```

- [ ] **Step 3: Register the module**

Edit `src-tauri/src/core/mod.rs` (or wherever sibling modules like `serato` and `config` are declared). Add:

```rust
pub mod permissions;
```

- [ ] **Step 4: Run the new tests**

```bash
cd src-tauri && cargo test -p cadence_lib --lib core::permissions
```

Expected: 2 tests pass.

- [ ] **Step 5: Register `prime_filesystem_access` in the Tauri invoke handler**

In `src-tauri/src/lib.rs`, locate the `tauri::generate_handler![...]` macro call (search for `scan_for_file,` which is in the same handler). Add `core::permissions::prime_filesystem_access,` to the list. Example:

```rust
            scan_for_file,
            batch_scan_missing_files,
            core::permissions::prime_filesystem_access,
            // ... rest of handlers ...
```

- [ ] **Step 6: Build**

```bash
cd src-tauri && cargo build --lib
```

Expected: clean build.

- [ ] **Step 7: clippy + fmt**

```bash
cd src-tauri && cargo fmt && cargo clippy --lib -- -D warnings
```

Expected: clean.

- [ ] **Step 8: Commit**

```bash
git add src-tauri/src/core/permissions.rs src-tauri/src/core/mod.rs src-tauri/src/lib.rs
git commit -m "feat(permissions): prime_filesystem_access primes TCC dialogs in one batch"
```

---

## Task 6: Add Info.plist usage descriptions

**Files:**
- Modify: `src-tauri/tauri.conf.json` (under `bundle.macOS`)

- [ ] **Step 1: Read the current `bundle.macOS` block**

```bash
sed -n '/"macOS":/,/^    }/p' /Users/nadim/Projects/cadence/dj/src-tauri/tauri.conf.json | head -30
```

Locate the closing `}` of the `macOS` object — the new `infoPlist` key goes inside it.

- [ ] **Step 2: Add the `infoPlist` block**

Edit `src-tauri/tauri.conf.json`. Inside `bundle.macOS`, immediately after the `dmg` block, add (note the trailing comma on the previous block):

```json
        "infoPlist": {
          "NSDesktopFolderUsageDescription":    "Cadence reads your Desktop to locate music files that may have moved here.",
          "NSDownloadsFolderUsageDescription":  "Cadence reads your Downloads folder to locate music files.",
          "NSDocumentsFolderUsageDescription":  "Cadence reads your Documents folder to locate music files.",
          "NSRemovableVolumesUsageDescription": "Cadence reads connected drives to locate music files and Serato libraries."
        }
```

- [ ] **Step 3: Validate JSON**

```bash
cd /Users/nadim/Projects/cadence/dj && python3 -m json.tool src-tauri/tauri.conf.json > /dev/null && echo "JSON valid"
```

Expected: `JSON valid`.

- [ ] **Step 4: Verify Tauri accepts the schema**

```bash
cd /Users/nadim/Projects/cadence/dj/src-tauri && cargo build --lib 2>&1 | grep -i "tauri.conf" | head -5
```

Expected: no `tauri.conf.json` validation errors. (If Tauri's schema rejects the key path, double-check by consulting `https://schema.tauri.app/config/2` — the schema referenced at line 2 of `tauri.conf.json`.)

- [ ] **Step 5: Commit**

```bash
git add src-tauri/tauri.conf.json
git commit -m "feat(macos): custom TCC usage descriptions for music folder access"
```

---

## Task 7: Build the `PermissionPrimer` React component

**Files:**
- Create: `src/components/PermissionPrimer.tsx`
- Create: `src/components/permissionPrimerLogic.ts` (pure helper extracted for testing)
- Create: `tests/permissionPrimerLogic.test.ts`

The project's existing test suite tests pure logic (see `tests/*.test.ts`); no `@testing-library/react` is installed and no `.tsx` test files exist. To follow that convention, the component is split: a tiny pure module (`permissionPrimerLogic.ts`) holds the testable logic, and `PermissionPrimer.tsx` is a thin React shell that renders it. Manual smoke in Task 10 covers the React rendering behavior.

- [ ] **Step 1: Write the failing test for the pure logic**

Create `tests/permissionPrimerLogic.test.ts`:

```ts
import { describe, expect, test } from "vitest";
import {
  scopeLabel,
  allGranted,
  type ScopeStatus,
} from "../src/components/permissionPrimerLogic";

describe("permissionPrimerLogic", () => {
  test("scopeLabel returns human label for each scope", () => {
    expect(scopeLabel("music")).toBe("Music folder");
    expect(scopeLabel("downloads")).toBe("Downloads folder");
    expect(scopeLabel("desktop")).toBe("Desktop folder");
    expect(scopeLabel("volumes")).toBe("Connected drives");
  });

  test("allGranted returns true when every scope granted", () => {
    const statuses: ScopeStatus[] = [
      { scope: "music", granted: true, error: null },
      { scope: "downloads", granted: true, error: null },
      { scope: "desktop", granted: true, error: null },
      { scope: "volumes", granted: true, error: null },
    ];
    expect(allGranted(statuses)).toBe(true);
  });

  test("allGranted returns false when any scope denied", () => {
    const statuses: ScopeStatus[] = [
      { scope: "music", granted: true, error: null },
      { scope: "downloads", granted: false, error: "Operation not permitted" },
      { scope: "desktop", granted: true, error: null },
      { scope: "volumes", granted: true, error: null },
    ];
    expect(allGranted(statuses)).toBe(false);
  });

  test("allGranted returns false on empty array (defensive)", () => {
    // An IPC failure that produced no statuses must not be treated as "granted".
    expect(allGranted([])).toBe(false);
  });
});
```

- [ ] **Step 2: Run the test**

```bash
cd /Users/nadim/Projects/cadence/dj && npx vitest run tests/permissionPrimerLogic.test.ts
```

Expected: FAIL — `Cannot find module '../src/components/permissionPrimerLogic'`.

- [ ] **Step 3a: Create the pure logic module**

Create `src/components/permissionPrimerLogic.ts`:

```ts
export interface ScopeStatus {
  scope: "music" | "downloads" | "desktop" | "volumes";
  granted: boolean;
  error: string | null;
}

const SCOPE_LABELS: Record<ScopeStatus["scope"], string> = {
  music: "Music folder",
  downloads: "Downloads folder",
  desktop: "Desktop folder",
  volumes: "Connected drives",
};

export function scopeLabel(scope: ScopeStatus["scope"]): string {
  return SCOPE_LABELS[scope];
}

export function allGranted(statuses: ScopeStatus[]): boolean {
  if (statuses.length === 0) return false;
  return statuses.every((s) => s.granted);
}
```

- [ ] **Step 3b: Create the component**

Create `src/components/PermissionPrimer.tsx`:

```tsx
import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  allGranted,
  scopeLabel,
  type ScopeStatus,
} from "./permissionPrimerLogic";

interface Props {
  onComplete: (allGranted: boolean) => void;
}

export function PermissionPrimer({ onComplete }: Props) {
  const [statuses, setStatuses] = useState<ScopeStatus[] | null>(null);
  const [running, setRunning] = useState(false);

  async function handleGrant() {
    setRunning(true);
    try {
      const result = await invoke<ScopeStatus[]>("prime_filesystem_access");
      setStatuses(result);
      onComplete(allGranted(result));
    } catch {
      setStatuses([]);
      onComplete(false);
    } finally {
      setRunning(false);
    }
  }

  if (statuses === null) {
    return (
      <div className="permission-primer">
        <h2>Grant access to your music folders</h2>
        <p>
          Cadence needs to read your music folders to find missing files, scan
          your library, and surface health issues. macOS will ask permission
          once per location. Grant once — never asked again.
        </p>
        <button onClick={handleGrant} disabled={running}>
          {running ? "Requesting..." : "Grant access"}
        </button>
      </div>
    );
  }

  return (
    <div className="permission-primer">
      <h2>Permission status</h2>
      <ul>
        {statuses.map((s) => (
          <li key={s.scope}>
            <span aria-hidden>{s.granted ? "✓" : "✗"}</span>{" "}
            {scopeLabel(s.scope)}: {s.granted ? "Granted" : "Denied"}
          </li>
        ))}
      </ul>
      {statuses.some((s) => !s.granted) && (
        <p>
          You can change these anytime in System Settings → Privacy & Security
          → Files and Folders.
        </p>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Run the logic test**

```bash
cd /Users/nadim/Projects/cadence/dj && npx vitest run tests/permissionPrimerLogic.test.ts
```

Expected: 4 tests pass.

- [ ] **Step 5: tsc check**

```bash
cd /Users/nadim/Projects/cadence/dj && npx tsc --noEmit
```

Expected: clean.

- [ ] **Step 6: Commit**

```bash
git add src/components/PermissionPrimer.tsx src/components/permissionPrimerLogic.ts tests/permissionPrimerLogic.test.ts
git commit -m "feat(ui): PermissionPrimer component for TCC priming"
```

---

## Task 8: Integrate `PermissionPrimer` into Onboarding

**Files:**
- Modify: `src/Onboarding.tsx`

- [ ] **Step 1: Read the existing onboarding step structure**

```bash
grep -n "useState\|step\|Step\|setStep\|currentStep" /Users/nadim/Projects/cadence/dj/src/Onboarding.tsx | head -30
```

Identify the state variable that holds the current step and the array/list of steps. Note the pattern (likely a `useState<number>` plus a switch/conditional render).

- [ ] **Step 2: Insert the new step before the scan card**

In `src/Onboarding.tsx`, locate the step that introduces the library scan (search for "Library health scan" or similar; the changelog mentions this card on line 954). Add a new step *before* it. The new step:

- Renders `<PermissionPrimer onComplete={(allGranted) => { sessionStorage.setItem("cadence_fs_primed", "true"); next(); }} />` (always advance regardless of `allGranted` — denial is non-blocking).
- Has a "Skip for now" link/button that also calls `next()` without setting the flag.

Concretely, import at top:

```tsx
import { PermissionPrimer } from "./components/PermissionPrimer";
```

Insert the step. (Exact insertion site depends on whether steps are an array of components or a switch — adapt to the existing pattern. Do not refactor the surrounding step machinery.)

- [ ] **Step 3: tsc**

```bash
cd /Users/nadim/Projects/cadence/dj && npx tsc --noEmit
```

Expected: clean.

- [ ] **Step 4: vitest (Onboarding tests, if any exist)**

```bash
cd /Users/nadim/Projects/cadence/dj && npx vitest run --related src/Onboarding.tsx
```

Expected: pre-existing tests still pass (we're additive).

- [ ] **Step 5: Manual smoke**

```bash
cd /Users/nadim/Projects/cadence/dj && npm run tauri dev
```

(In a separate shell so the dev session continues.) Reset TCC for the dev build:

```bash
tccutil reset All com.cadencedj.app
```

Walk through onboarding. Expected: the new step appears, Grant access triggers 4 OS dialogs in sequence, status renders for each, advance works.

- [ ] **Step 6: Commit**

```bash
git add src/Onboarding.tsx
git commit -m "feat(onboarding): add Grant access step before library scan"
```

---

## Task 9: Gate `handleScanForFile` on permission priming

**Files:**
- Modify: `src/panels/HealthPanel.tsx`

- [ ] **Step 1: Read the current `handleScanForFile`**

The function lives at `src/panels/HealthPanel.tsx:743`. The gate goes at the very top of the function body, before the existing `const filename = track.filePath.split("/").pop() || "";` line.

- [ ] **Step 2: Add a modal-renderer state hook**

Near the other `useState` hooks in the component (search for `const [scanResults, setScanResults] = useState`), add:

```tsx
const [primerOpen, setPrimerOpen] = useState(false);
const primerResolveRef = useRef<((granted: boolean) => void) | null>(null);

const showPermissionPrimer = useCallback((): Promise<boolean> => {
  return new Promise((resolve) => {
    primerResolveRef.current = resolve;
    setPrimerOpen(true);
  });
}, []);
```

Add the import:

```tsx
import { useRef } from "react";
import { PermissionPrimer } from "../components/PermissionPrimer";
```

- [ ] **Step 3: Add the gate in `handleScanForFile`**

Replace the start of `handleScanForFile` (around line 743):

```tsx
const handleScanForFile = useCallback(async (track: HealthTrack, e: React.MouseEvent) => {
  if (sessionStorage.getItem("cadence_fs_primed") !== "true") {
    const granted = await showPermissionPrimer();
    if (!granted) return;
    sessionStorage.setItem("cadence_fs_primed", "true");
  }
  const filename = track.filePath.split("/").pop() || "";
  // ... rest of existing function unchanged ...
```

- [ ] **Step 4: Render the modal**

In the component's JSX return, near where other modals/overlays are rendered (e.g., next to `relocatePreview`):

```tsx
{primerOpen && (
  <div className="modal-backdrop" onClick={() => {
    setPrimerOpen(false);
    primerResolveRef.current?.(false);
    primerResolveRef.current = null;
  }}>
    <div className="modal" onClick={(e) => e.stopPropagation()}>
      <PermissionPrimer onComplete={(granted) => {
        setPrimerOpen(false);
        primerResolveRef.current?.(granted);
        primerResolveRef.current = null;
      }} />
    </div>
  </div>
)}
```

(If the project has a shared Modal component, use it instead of the inline backdrop.)

- [ ] **Step 5: tsc**

```bash
cd /Users/nadim/Projects/cadence/dj && npx tsc --noEmit
```

Expected: clean.

- [ ] **Step 6: vitest**

```bash
cd /Users/nadim/Projects/cadence/dj && npx vitest run
```

Expected: existing 212 tests pass + the 3 new component tests from Task 7.

- [ ] **Step 7: Commit**

```bash
git add src/panels/HealthPanel.tsx
git commit -m "feat(health): pre-Locate gate primes filesystem access on first use"
```

---

## Task 10: End-to-end manual smoke + gate check

**Files:**
- None (test-only step)

- [ ] **Step 1: Reset TCC for the bundle**

```bash
tccutil reset All com.cadencedj.app
```

- [ ] **Step 2: Build a fresh dev bundle**

```bash
cd /Users/nadim/Projects/cadence/dj && npm run tauri dev
```

- [ ] **Step 3: Smoke 1 — fresh-install path**

Walk through onboarding from the new "Grant access" step. Expected:
- 4 OS dialogs appear in sequence: Music, Downloads, Desktop, Removable Volumes
- Each dialog uses Cadence's custom copy (not the generic system text)
- Click Allow on all 4 → 4 green checks render → step advances
- Run a Locate on a missing file → no further dialogs

- [ ] **Step 4: Smoke 2 — skip + in-app re-prompt**

Reset TCC again. Re-launch. During onboarding, click "Skip for now". In the app, click Locate on a missing file. Expected:
- In-app modal renders (not OS dialog yet)
- Click Grant access → OS dialogs fire
- Subsequent Locate clicks: no modal, no OS dialogs

- [ ] **Step 5: Smoke 3 — Serato multi-DB**

Plug in an external drive that has its own `_Serato_/database V2`. Run Analyze in HealthPanel. Expected:
- Missing-files count includes tracks from the external library
- Tracks display with paths under `/Volumes/<DRIVE>/...`

- [ ] **Step 6: Smoke 4 — no-Serato regression**

Temporarily rename `~/Music/_Serato_` to `~/Music/_Serato_.bak`. Disconnect external drives. Re-run Analyze. Expected:
- No panic, no error toasts
- Health counts reflect rekordbox-only data
- Restore: `mv ~/Music/_Serato_.bak ~/Music/_Serato_`

- [ ] **Step 7: Smoke 5 — drive disconnect mid-session**

With an external Serato drive plugged in, start Analyze. While it's running, unplug the drive. Expected:
- Scan completes without crash
- That drive's tracks contribute 0 entries (silent skip)

- [ ] **Step 8: Run all gates**

```bash
cd /Users/nadim/Projects/cadence/dj/src-tauri && cargo fmt && cargo clippy --lib -- -D warnings && cargo test -p cadence_lib --lib
cd /Users/nadim/Projects/cadence/dj && npx tsc --noEmit && npx vitest run
```

Expected: every step clean. Rust tests: 539 baseline + new from Tasks 1, 2, 3, 5 (counts may vary slightly with new test bodies). Vitest: 212 baseline + 4 from Task 7.

- [ ] **Step 9: Coverage check on new Rust code**

```bash
cd /Users/nadim/Projects/cadence/dj/src-tauri && cargo llvm-cov --lib --html
```

Open `target/llvm-cov/html/index.html`. Confirm `core/permissions.rs` and the new functions in `core/serato.rs` (`decode_pfil_path`, `discover_serato_databases`, `discover_serato_databases_in`) are at ≥ 80% line coverage.

- [ ] **Step 10: Run code-gate**

Invoke the `code-gate` skill on the diff before declaring done. Address any findings.

- [ ] **Step 11: Run ship-check before any push or build**

Invoke the `ship-check` skill. Do NOT push or rebuild the DMG without explicit user approval per project CLAUDE.md.

- [ ] **Step 12: Mark plan complete**

No commit; this is a verification step.

---

## Out-of-scope follow-ups (recorded for posterity)

- Multi-DB writes (relocate, sync) for external Serato libraries.
- `collect_serato_paths` multi-DB awareness (Library panel `in_serato` flag).
- Persisting external-Serato-library locations to surface "offline" tracks for currently-disconnected drives.
- Parallel parse with `rayon` if real-world multi-DB scan times become a complaint.
