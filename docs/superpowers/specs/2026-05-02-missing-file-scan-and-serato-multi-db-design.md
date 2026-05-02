# Missing-File Scan Permissions + Serato Multi-Database Design

**Date:** 2026-05-02
**Target version:** Cadence 0.9.7+1 (next dot release)
**Status:** Draft — pending user approval

## Problem

Two distinct user-reported regressions in the 0.9.7 missing-file flow:

1. **Permission prompt cascade.** When the user runs Locate on missing files, macOS Transparency / Consent / Control (TCC) shows fresh permission dialogs ("allow per song / per folder / music library"). Each dialog blocks the scan. The cascade happens because the hardened-runtime entitlements (`Cadence.entitlements`) declare only `com.apple.security.files.user-selected.read-write`, but `scan_for_file` (`src-tauri/src/lib.rs:1508`) walks `~/Music`, `~/Downloads`, `~/Desktop`, `/Volumes/*` directly. macOS treats the first `read_dir` of each protected scope as an access request and prompts the user. There is no upfront onboarding step that primes these grants, so the prompts land mid-task.

2. **Serato undercount.** Cadence reads only `~/Music/_Serato_/database V2` (`serato_dir()` at `lib.rs:108`). Serato itself maintains a separate database per external drive at `/Volumes/<DRIVE>/_Serato_/database V2`. Tracks living on external drives never enter `collect_all_health_tracks` (`lib.rs:1278`), so missing-files counts are far lower than what Serato shows. A secondary defect is in `parse_serato_main_db` (`core/serato.rs:96–101`), which prepends `/` to relative `pfil` paths regardless of which drive the database lives on — incorrect when parsing an external-drive database.

## Goals

- One upfront onboarding step that grants all needed file-system permissions in a single user action, with custom usage-description copy.
- Post-onboarding, never prompt per song. If the user skipped or denied earlier, show one in-app modal that re-runs the same priming sequence.
- Serato missing-file detection sees every connected drive's `_Serato_` database.
- Per-database path decoding that produces correct absolute paths regardless of which drive the database lives on.

## Non-goals

- Persisting a list of previously-seen external Serato libraries to surface "offline" tracks for disconnected drives. (Considered as B in the brainstorming; deferred — A is the baseline that matches Serato's own behavior.)
- Writing back to external Serato databases. Existing writes (relocate, sync) remain boot-volume-only. Multi-database writes need their own design (canonical-DB selection, conflict resolution).
- Updating `collect_serato_paths` (`lib.rs:3691`) to be multi-DB. Affects only the Library panel's `in_serato` flag, not missing-files counting. Documented limitation.
- Switching to security-scoped bookmarks / a user-picked-folder model. Considered as P3; rejected as overkill for this bug.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│ NEW: src-tauri/src/core/permissions.rs                          │
│   prime_filesystem_access() Tauri command                       │
│   walks 4 sentinel paths, returns Vec<ScopeStatus>              │
│   consumed by Onboarding step + in-app pre-Locate modal         │
└─────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────┐
│ EXTENDED: src-tauri/src/core/serato.rs + lib.rs                 │
│   discover_serato_databases(home) → Vec<SeratoDb>               │
│   decode_pfil_path(raw, volume_root) → PathBuf                  │
│   parse_serato_main_db(&SeratoDb) → HashMap<String, TopTrack>   │
│   collect_all_health_tracks loops over all discovered DBs       │
└─────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────┐
│ BUILD CONFIG: src-tauri/tauri.conf.json                         │
│   bundle.macOS.infoPlist: 4 NS*UsageDescription keys            │
└─────────────────────────────────────────────────────────────────┘
┌─────────────────────────────────────────────────────────────────┐
│ FRONTEND:                                                       │
│   Onboarding.tsx: new "Grant access" step before scan card      │
│   HealthPanel.tsx: pre-Locate modal that calls prime_*()        │
└─────────────────────────────────────────────────────────────────┘
```

### Boundaries

- The `permissions` module knows nothing about Serato or rekordbox. It walks paths.
- The `serato` module knows nothing about TCC. It reads files; permission denial logs and skips that database without breaking the rest of the scan.
- Volume-root path decoding lives in `serato.rs` as a pure function (`decode_pfil_path`) for unit-test isolation.
- Existing `serato_dir()` (boot-volume default) is left untouched. `discover_serato_databases` is additive.

## Components

### Bug 1 — Permissions

**`core/permissions.rs`**

```rust
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeStatus {
    pub scope: &'static str,    // "music" | "downloads" | "desktop" | "volumes"
    pub granted: bool,          // true if read_dir succeeded
    pub error: Option<String>,  // OS error string when denied
}

#[tauri::command]
pub async fn prime_filesystem_access() -> Vec<ScopeStatus> {
    // Run on the blocking pool. Each scope gets one read_dir attempt.
    // First read of a TCC-protected path triggers the OS dialog.
    // Order: Music → Downloads → Desktop → Volumes
    // (most-likely-needed first, so a user who clicks Allow then Cancel
    // still gets the highest-value scope.)
}
```

Registered in `lib.rs` `invoke_handler` alongside existing commands.

**`tauri.conf.json` additions**

```json
"bundle": {
  "macOS": {
    "infoPlist": {
      "NSDesktopFolderUsageDescription":    "Cadence reads your Desktop to locate music files that may have moved here.",
      "NSDownloadsFolderUsageDescription":  "Cadence reads your Downloads folder to locate music files.",
      "NSDocumentsFolderUsageDescription":  "Cadence reads your Documents folder to locate music files.",
      "NSRemovableVolumesUsageDescription": "Cadence reads connected drives to locate music files and Serato libraries."
    }
  }
}
```

`NSAppleMusicUsageDescription` / `NSMusicLibraryUsageDescription` are intentionally **not** added — those gate the iTunes/Music *app* library, not the `~/Music` folder. The four above are the TCC-gated scopes Cadence actually hits.

**Onboarding step (`src/Onboarding.tsx`)**

A new step inserted before the existing scan card, with copy along the lines of:

> **Grant access to your music folders**
> Cadence needs to read your music folders to find missing files, scan your library, and surface health issues. macOS will ask permission once per location. Grant once — never asked again.
>
> [ Grant access ]   [ Skip for now ]

On Grant click: `invoke('prime_filesystem_access')` → render per-scope status (4 rows: Music, Downloads, Desktop, Connected Drives — green check or amber "Denied" with deep link to System Settings → Privacy & Security). The Skip button is always available; denial is non-blocking.

**In-app re-prompt (`src/panels/HealthPanel.tsx`)**

Pre-Locate guard added to `handleScanForFile` (`HealthPanel.tsx:743`):

```ts
const handleScanForFile = useCallback(async (track, e) => {
  if (sessionStorage.getItem('cadence_fs_primed') !== 'true') {
    const granted = await showPermissionModal();  // new modal
    if (!granted) return;
    sessionStorage.setItem('cadence_fs_primed', 'true');
  }
  // ...existing scan code...
});
```

Modal copy mirrors the onboarding step verbatim. The sessionStorage flag is per-launch so we re-check on each fresh launch (matches the macOS model where a user may change their grant in System Settings between launches).

### Bug 2 — Serato multi-database

**`core/serato.rs` — new types and helpers**

```rust
#[derive(Debug, Clone)]
pub struct SeratoDb {
    pub db_path: PathBuf,        // .../_Serato_/database V2
    pub volume_root: PathBuf,    // / for boot, /Volumes/GIGS for external
}

pub fn discover_serato_databases(home: &str) -> Vec<SeratoDb> {
    let mut dbs = Vec::new();

    // Boot volume — preserves existing behavior.
    let boot = PathBuf::from(home).join("Music/_Serato_/database V2");
    if boot.exists() {
        dbs.push(SeratoDb { db_path: boot, volume_root: PathBuf::from("/") });
    }

    // External volumes.
    if let Ok(entries) = std::fs::read_dir("/Volumes") {
        for entry in entries.flatten() {
            let vol = entry.path();
            let candidate = vol.join("_Serato_/database V2");
            if candidate.exists() {
                dbs.push(SeratoDb { db_path: candidate, volume_root: vol });
            }
        }
    }
    dbs
}

pub fn decode_pfil_path(raw: &str, volume_root: &Path) -> PathBuf {
    // Serato stores pfil paths without a leading slash, relative to the
    // database's volume root.
    //   Boot DB volume_root = "/"               → "/Users/x/Music/song.mp3"
    //   GIGS DB volume_root = "/Volumes/GIGS"   → "/Volumes/GIGS/Music/song.mp3"
    if raw.starts_with('/') {
        PathBuf::from(raw)  // defensive: already absolute
    } else {
        volume_root.join(raw)
    }
}
```

**`parse_serato_main_db` signature change**

```rust
pub fn parse_serato_main_db(db: &SeratoDb) -> HashMap<String, TopTrack>
```

The `pfil` decode block (currently `core/serato.rs:96–101`) becomes:

```rust
b"pfil" => {
    let raw = decode_utf16be(val);
    file = decode_pfil_path(&raw, &db.volume_root)
        .to_string_lossy()
        .into_owned();
}
```

All call sites of `parse_serato_main_db` migrate from passing a `&str` path to constructing a `SeratoDb` with the appropriate `volume_root`. For the legacy boot-only call sites (`lib.rs:950`, `1731`, `3692`, `3766`, `5499`, `5793`), the migration is mechanical: wrap the existing path in `SeratoDb { db_path: ..., volume_root: PathBuf::from("/") }`.

**`collect_all_health_tracks` (`lib.rs:1316–1345`)**

```rust
for db in core::serato::discover_serato_databases(&home) {
    let track_map = parse_serato_main_db(&db);
    let sessions_dir = format!("{}/History/Sessions", serato_dir(&home));
    let play_counts = if std::path::Path::new(&sessions_dir).exists() {
        count_serato_plays(&sessions_dir)
    } else {
        HashMap::new()
    };
    for (fp, t) in &track_map {
        // existing HealthTrack construction unchanged
    }
}
```

Sessions still come from boot-volume Serato — Serato writes session history only to the boot `_Serato_` regardless of which library a track came from.

## Data flow

### Onboarding

```
User clicks "Grant access"
  → invoke("prime_filesystem_access")
    → read_dir(~/Music)        triggers TCC for Music
    → read_dir(~/Downloads)    triggers TCC for Downloads
    → read_dir(~/Desktop)      triggers TCC for Desktop
    → read_dir(/Volumes)       triggers TCC for Removable Volumes
  → returns Vec<ScopeStatus>
  → UI shows green check per granted scope
  → user advances; sessionStorage.cadence_fs_primed = "true"
```

### In-app first Locate (post-skip path)

```
HealthPanel.handleScanForFile
  → sessionStorage.cadence_fs_primed === "true"?
    → yes: proceed straight to scan_for_file
    → no:
      → render permission modal
      → on confirm: invoke("prime_filesystem_access")
      → set sessionStorage.cadence_fs_primed = "true"
      → proceed to scan_for_file
```

### Serato multi-DB scan

```
collect_all_health_tracks (cold reparse)
  → discover_serato_databases(home)
    → returns [boot, GIGS, BACKUP, ...]
  → for each db:
    → parse_serato_main_db(&db)
    → decode each pfil with db.volume_root
    → merge into HealthTrack vec
  → cache result in HEALTH_TRACK_CACHE + SQLite
```

## Error handling and edge cases

### Permissions

| Scenario | Behavior |
|---|---|
| User clicks Allow on all 4 OS dialogs | All scopes granted. Onboarding shows 4 green checks, advances. |
| User clicks Don't Allow on some | That scope returns `granted: false`. Onboarding shows mixed state with copy linking to System Settings. Advance still works (non-blocking). |
| `/Volumes` is empty | `read_dir("/Volumes")` succeeds with 0 entries — counts as granted. No false-deny. |
| macOS < 10.15 | TCC for Documents/Desktop/Downloads doesn't exist pre-Catalina. `read_dir` succeeds normally. Same code path. |
| `prime_filesystem_access` invoked twice in one session | Second call is a no-op for already-granted scopes. Returns same status. Safe to retry. |
| User denies, grants later in System Settings | Next launch re-checks; if granted, modal is skipped automatically. |
| `invoke` rejects (IPC failure) | Frontend toasts "Couldn't request permissions — try again." Onboarding does not advance. |

No silent failures: every denied scope is reflected in `Vec<ScopeStatus>`. We never claim granted without a successful `read_dir`.

### Serato multi-DB

| Scenario | Behavior |
|---|---|
| External `/Volumes/GIGS/_Serato_/database V2` exists, drive readable | Parsed and merged. Tracks decoded with `volume_root = /Volumes/GIGS`. |
| External drive present, no `_Serato_` folder | Skipped silently — not a Serato drive. |
| Drive present, DB exists, `read` returns permission denied | `parse_serato_main_db` returns `HashMap::new()` and logs to stderr (existing behavior at `core/serato.rs:53–57`). Whole scan still succeeds; that DB contributes 0 tracks. |
| Drive present but I/O slow | Inside cold-reparse path, behind `HEALTH_TRACK_CACHE`. Scan blocks for the duration, same as today. No new timeout. If real-world drives prove slow, parallel parse with `rayon` is the documented follow-up. |
| Two databases reference the same track path | Last write wins in the loop. Rare; cosmetic duplicate at worst. Acceptable. |
| `pfil` already absolute (defensive) | `decode_pfil_path` returns it as-is. Matches old behavior. |
| Boot-volume Serato DB doesn't exist | `discover_serato_databases` returns externals only, or empty. No-op for users without Serato. |
| User has Serato but no external drives | Identical behavior to today. No regression risk for boot-only users. |
| Existing writes (relocate, sync) target boot DB only | Existing behavior preserved. Documented limitation. |
| `collect_serato_paths` still scans only boot DB | A user with an external Serato library could see `in_serato: false` for tracks that ARE in their external DB. Affects Library panel's `in_serato` flag, not missing-files count. Documented limitation; follow-up if it becomes a complaint. |

### Cross-cutting

- Cache invalidation: existing `HEALTH_TRACK_CACHE` and `clear_health_track_cache` already cover the new code path. No change.
- No new external dependencies. `walkdir` already in tree.

## Testing

### Rust unit tests (in-tree, `#[cfg(test)]`)

`core/serato.rs`:

```rust
#[cfg(test)]
mod pfil_decode_tests {
    use super::*;
    use rstest::rstest;
    use std::path::Path;

    #[rstest]
    #[case("Users/dj/Music/song.mp3", "/", "/Users/dj/Music/song.mp3")]
    #[case("Music/song.mp3", "/Volumes/GIGS", "/Volumes/GIGS/Music/song.mp3")]
    #[case("/already/absolute.mp3", "/Volumes/GIGS", "/already/absolute.mp3")]
    #[case("", "/", "/")]
    fn decodes_pfil_relative_to_volume_root(
        #[case] raw: &str,
        #[case] root: &str,
        #[case] expected: &str,
    ) {
        let result = decode_pfil_path(raw, Path::new(root));
        assert_eq!(result, PathBuf::from(expected));
    }
}

#[cfg(test)]
mod discover_db_tests {
    // discover_serato_databases gains a test-only sibling
    // discover_serato_databases_in(home, volumes_root) so tests can
    // exercise a tempdir instead of the real /Volumes.

    #[test]
    fn finds_boot_db_when_present() {
        // tempdir mocks home/Music/_Serato_/database V2; assert one SeratoDb returned with volume_root = "/"
    }

    #[test]
    fn ignores_volumes_without_serato_folder() {
        // tempdir mock /Volumes with two volumes, neither has _Serato_; assert empty result
    }

    #[test]
    fn finds_multiple_external_dbs() {
        // tempdir mock /Volumes/A and /Volumes/B both with _Serato_/database V2; assert 2 results, correct volume_root each
    }

    #[test]
    fn returns_empty_when_no_db_anywhere() {
        // empty home + empty /Volumes; assert Vec::new()
    }

    #[test]
    fn skips_unreadable_volumes_without_panicking() {
        // a /Volumes entry with permission-denied read on _Serato_; assert function returns without panic and skips that volume
    }
}
```

`core/permissions.rs`:

```rust
#[cfg(test)]
mod tests {
    #[tokio::test]
    async fn returns_one_entry_per_scope() {
        let result = prime_filesystem_access().await;
        assert_eq!(result.len(), 4);
        let scopes: Vec<&str> = result.iter().map(|s| s.scope).collect();
        assert_eq!(scopes, ["music", "downloads", "desktop", "volumes"]);
    }

    #[tokio::test]
    async fn never_panics_on_missing_paths() {
        let _ = prime_filesystem_access().await;
    }
}
```

Integration: one rstest case constructs two fake Serato DBs in a tempdir, invokes the multi-DB path, and asserts merged track count == sum of per-DB counts.

### Frontend tests (vitest)

`Onboarding.test.tsx`:

```ts
test("permission step calls prime_filesystem_access on Grant click", async () => {
  // mock invoke; render onboarding at the new step; click Grant; assert invoke called with "prime_filesystem_access"; mock returns 4 granted; assert step advances
});

test("permission step shows mixed state when some scopes denied", async () => {
  // mock returns 2 granted + 2 denied; assert per-scope status renders and Skip remains available
});
```

`HealthPanel.test.tsx`:

```ts
test("shows pre-Locate modal on first scan_for_file call when not primed", async () => {
  // sessionStorage empty; click Locate; assert modal renders
});

test("skips modal when sessionStorage flag is set", async () => {
  // sessionStorage.cadence_fs_primed = "true"; click Locate; assert no modal, scan_for_file invoked directly
});
```

### Manual smoke tests

1. **Fresh install path:** `tccutil reset All com.cadencedj.app`; delete `~/Library/Preferences/com.cadencedj.app.plist`; launch 0.9.7+1; walk through onboarding; click Grant access; confirm 4 OS dialogs in sequence with the new custom copy. Verify subsequent Locate clicks never trigger another OS dialog.
2. **Skip-and-deny path:** during onboarding, click Skip; in-app, click Locate on a missing file; assert in-app modal appears; click Grant; OS dialogs fire; flow proceeds.
3. **Serato multi-DB path:** plug in an external drive that has its own `_Serato_/database V2`; in HealthPanel, run Analyze; assert missing-files count now matches what the user expects.
4. **No-Serato regression:** delete `~/Music/_Serato_`; no external drives; verify scan still works (rekordbox-only path), no panics, no error toasts.
5. **External drive disconnected mid-session:** start scan; unplug drive halfway. Verify Cadence handles `read_dir` failure on the gone path gracefully — DB just contributes 0 tracks, no crash.

### Coverage

80%+ line coverage on new `permissions.rs` and the new code in `serato.rs` (`cargo llvm-cov`).

### Gates before "done"

- `cargo fmt` clean
- `cargo clippy -- -D warnings` clean
- `cargo test` green (existing 539 + new tests)
- `tsc --noEmit` clean
- `vitest` green (existing 212 + new tests)
- `code-gate` skill review
- `ship-check` skill before any push/build

## Build / release

This change requires a rebuild + re-notarize of the universal DMG (Info.plist additions are baked into the bundle). Treat as a **0.9.7+1 dot release** — no version-string change in the user-facing UI is strictly required, but the build number should bump so Sparkle/in-app-updater clients pick it up.

## Out-of-scope follow-ups

- Multi-DB writes (relocate, sync) for external Serato libraries.
- `collect_serato_paths` multi-DB awareness (affects Library panel `in_serato` flag).
- Persisting external-Serato-library locations to surface "offline" tracks for currently-disconnected drives.
- Parallel parse with `rayon` if real-world multi-DB scan times become a complaint.
