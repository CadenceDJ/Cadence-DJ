# Metadata Recovery & Track Cleanup — Technical Spec

**Scope:** Changes from v0.8.4 baseline toward Release 1 Missing Tags / Metadata Recovery
**Audience:** Rust backend developer (src-tauri/src/lib.rs and related modules)
**Status:** Detection improvement landed; enrichment pipeline not yet built

---

## 1. What Changed Already (v0.8.4 → current)

### `is_effectively_empty_title()` — new Rust helper

**File:** `src-tauri/src/lib.rs`
**Used by:** scan-phase counter (Phase 4) + `get_missing_tags_tracks()` drilldown

Previously, title detection was `t.title.trim().is_empty()` — only caught literally empty strings. Now `is_effectively_empty_title()` catches:

| Pattern | Examples | Why |
|---|---|---|
| Bare numbers | `"01"`, `"1"`, `"001"` | Track number leftover from rip/export |
| Track N | `"Track 1"`, `"Track_01"`, `"Audio Track 3"` | Default DAW/ripper names |
| Placeholders | `"Untitled"`, `"Unknown"`, `"Unknown Title"`, `"No Title"`, `"New Track"` | Generic defaults |
| Single letters | `"A"`, `"B"` | Vinyl side markers without context |

Both call sites (scan phase line ~1327, drilldown line ~1617) use the same function so counts always match.

---

## 2. What Needs to Be Built (Rust Backend)

### 2.1 Title Cleaning Function

**Purpose:** Strip numbering junk from titles without destroying musical identity.

**Strip (junk only):**
- Numbering prefixes: `/^\d{1,3}[\.\-\s]+/` → `"03 - Strobe"` → `"Strobe"`
- Vinyl side markers: `/^[A-Z]\d[\.\-\s]+/` → `"A1 Blue Monday"` → `"Blue Monday"`
- Filename separators: `_` → space
- Leading/trailing dashes, dots, underscores
- Collapse multiple spaces, trim

**Normalize:**
- ALL-CAPS or all-lower → Title Case
- Preserve mixed-case as-is

**NEVER strip — protected version markers (case-insensitive):**
```
edit, remix, rework, mashup, bootleg, VIP,
intro, outro, intro edit, outro edit,
extended mix, extended, club mix, radio edit,
instrumental, acapella, a cappella,
re-drum, redrum, flip, dub, dub mix, original mix,
feat., ft., featuring
```

Parenthesized/bracketed variants are also protected: `(DJ Edit)`, `[Club Mix]`, `- Remix`

**If cleaning leaves < 2 chars → treat as effectively empty → needs fingerprint identification**

**Examples:**
```
"03 - strobe dj edit"           → "Strobe DJ Edit"
"A1 Blue Monday (Re-Drum)"     → "Blue Monday (Re-Drum)"
"01_midnight_city_extended"     → "Midnight City Extended"
"Track 1"                       → "" (effectively empty)
"04 - Opus (Club Mix)"         → "Opus (Club Mix)"
"STROBE (INTRO EDIT)"          → "Strobe (Intro Edit)"
```

**Rust location:** New function in `lib.rs`, called from enrichment pipeline. Not yet wired — `is_effectively_empty_title` is detection only for now.

### 2.2 Audio Fingerprinting (Chromaprint) — DONE

**Purpose:** Identify tracks when tags are empty/wrong by analyzing the audio itself.

**Approach:**
- Add `rusty-chromaprint` crate (pure Rust) or FFI to `fpcalc` binary
- Decode audio via existing `symphonia` → feed PCM to chromaprint → get fingerprint hash
- New Tauri command: `generate_audio_fingerprint(filePath: string) -> { fingerprint: string, duration: f64 }`

**Storage — new `analysis.db` table:**
```sql
CREATE TABLE audio_fingerprints (
    file_path TEXT NOT NULL,
    file_mtime INTEGER NOT NULL,       -- fast freshness shortcut
    file_size INTEGER NOT NULL,         -- fast freshness shortcut
    chromaprint TEXT NOT NULL,          -- the fingerprint string
    duration_secs REAL NOT NULL,        -- decoded duration
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (file_path)
);
```

**Cache rules:**
- Skip re-fingerprint if path + mtime + size unchanged
- Durable key for downstream lookups is the chromaprint hash, not the file path
- Fingerprints persist across relaunch

### 2.3 AcoustID Lookup — DONE

**Purpose:** Map audio fingerprint → MusicBrainz recording ID → canonical title/artist.

**Approach — two options (decide during implementation):**
- **Option A:** Rust HTTP client (`reqwest`) calling `api.acoustid.org/v2/lookup` directly from Tauri command
- **Option B:** New API route in Next.js website (`/api/metadata/acoustid`) called from frontend

**AcoustID API:**
- Endpoint: `https://api.acoustid.org/v2/lookup`
- Params: `client=<API_KEY>&fingerprint=<fp>&duration=<dur>&meta=recordings+releasegroups`
- Returns: MusicBrainz recording IDs, titles, artists, release groups
- Rate limit: ~3 req/sec (must throttle)

**Storage — new `analysis.db` table:**
```sql
CREATE TABLE acoustid_results (
    chromaprint TEXT NOT NULL,
    mbid TEXT,                          -- MusicBrainz recording ID (null if no match)
    matched_title TEXT,
    matched_artist TEXT,
    matched_duration_secs REAL,
    confidence REAL,
    raw_json TEXT,                      -- full API response for debugging
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (chromaprint)
);
```

**AcoustID API key:** Free registration at acoustid.org. Store in app config, not hardcoded.

### 2.4 Enrichment Cache / Persistence

**Purpose:** Store enrichment suggestions so they survive relaunch and don't require re-querying.

**New `analysis.db` table:**
```sql
CREATE TABLE enrichment_suggestions (
    file_path TEXT NOT NULL,
    chromaprint TEXT,                   -- null if identified by text search only
    suggested_title TEXT,
    suggested_artist TEXT,
    suggested_album TEXT,
    suggested_genre TEXT,
    suggested_artwork_url TEXT,
    source_provider TEXT NOT NULL,      -- "acoustid", "spotify", "apple_music", etc.
    confidence REAL NOT NULL,
    is_derivative_match INTEGER NOT NULL DEFAULT 0,  -- 1 if matched against original/sample
    reference_title TEXT,               -- original track title if derivative
    reference_artist TEXT,              -- original track artist if derivative
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (file_path, source_provider)
);

CREATE TABLE applied_enrichments (
    file_path TEXT NOT NULL,
    field TEXT NOT NULL,                -- "title", "artist", "album", etc.
    old_value TEXT,
    new_value TEXT,
    source_provider TEXT,
    applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);
```

### 2.5 Publish Enriched Tags to Source DBs — DONE

**All three write targets are wired and working:**
- `batch_write_tags` — writes to audio file ID3/Vorbis tags via lofty
- `publish_tags_to_serato` — writes to Serato database V2 (backup-first)
- `publish_tags_to_rekordbox` — writes to rb master.db via **bundled sqlcipher** (backup-first, no external CLI)

**Source-aware publish is live:** StoresPanel `handleApplySelected` calls all three in sequence after user applies enrichment suggestions. The track's source (`rekordbox`, `serato`, or `both`) determines which DBs are updated. Per-target result feedback shows green check or yellow warning for each target.

**Rekordbox CLI dependency eliminated:** All rb write paths (publish tags, resolve conflicts, relocate tracks, remove tracks, consolidation, sync inserts, playlist sync) now use `open_rb_master_db_readwrite()` — the same bundled sqlcipher that reads use. Zero external `sqlcipher` CLI dependency remains for any write operation.

---

## 3. DJ Derivative Version Rule

**This is the most important behavioral rule in the entire enrichment pipeline.**

### The Rule

Edits, remixes, mashups, bootlegs, re-drums, VIPs, intros/outros, extended mixes, club mixes, radio edits, instrumentals, acapellas, flips, reworks, dubs, and all other DJ-specific versions are **distinct track identities**. They are NOT the original song.

### Detection Signals

A file is flagged as a probable derivative when ANY of these are true:

1. **Duration mismatch** — local file duration differs from fingerprint match by >15% or >30 seconds (compare against both AcoustID match duration AND provider match duration when available)
2. **Version marker in title or filename** — cleaned title or raw filename contains a protected version marker (see list in 2.1)
3. **Partial fingerprint confidence** — AcoustID returns a match but with low/partial confidence
4. **Artist mismatch** — local artist credit differs from fingerprint match's artist

### Pipeline Order (CRITICAL)

Derivative detection **must run before** any high-confidence suggestion is surfaced:

```
1. Title clean (strip junk, preserve version markers)
2. Derivative check (scan cleaned title AND raw filename for markers; compare durations)
3. Confidence gate (if derivative → cap at 40%, block auto-apply)
4. Surface suggestion (only after derivative check has run)
```

### Behavior When Derivative Detected

| Scenario | Cadence Behavior |
|---|---|
| Fingerprint matches original song, file is clearly an edit | Show "Possible original: [title] by [artist]" as reference only. Preserve cleaned local title. Cap confidence at 40%. Require explicit user review. |
| File is unnamed AND fingerprint matches original | Clean local title if possible. Show reference match. Mark "Unresolved — needs review". Never auto-rename. |
| File is unnamed AND no confident match at all | Show as "Unresolved — needs review". Never force-rename to anything. |
| Fingerprint matches the exact version (same duration, same title) | Normal confidence scoring applies. Still require user review before apply. |

### What Cadence Must NEVER Do

- Rename `"Strobe (DJ Edit)"` to `"Strobe"`
- Rename a bootleg to the song it samples
- Auto-apply metadata from a fingerprint match when derivative signals are present
- Treat AcoustID/MusicBrainz results as naming truth for derivative versions
- Batch-apply suggestions for derivative-flagged tracks

---

## 4. Safety Requirements

1. **Never auto-write** — all suggestions shown as diff with per-field toggles
2. **Confidence visible** — each suggested value shows confidence % and source provider
3. **Provider visible** — user sees which service suggested what
4. **Preview before apply** — same pattern as Health duplicate review
5. **Undo mindset** — backup audio file tags before writing
6. **Persist suggestions separately from applied changes**
7. **Rate limit** — throttle AcoustID to ~3 req/sec, queue batch enrichment
8. **Never misidentify derivatives** — see Section 3
9. **Title cleaning preserves musical identity** — see Section 2.1
10. **Publishing to source DBs is safety-critical:**
    - Preview-first per target
    - Explicit apply per target (file tags, rb DB, sr DB individually)
    - Source-aware (show current value in each DB)
    - Backup before write, log what changed
    - Every write must produce visible confirmation or error

---

## 5. Provider Trust Matrix

| Provider | Trust | DJ Metadata Quality | R1 Status |
|---|---|---|---|
| **Beatport** | Highest | Accurate genre/BPM/key, DJ-native | Missing — needs API |
| **Beatsource** | Highest | Same catalog, open-format | Missing — needs API |
| **Apple Music** | High | Massive catalog, reliable | Working |
| **Spotify** | High | Massive catalog, audio features | Working |
| **Tidal** | Medium | Good catalog | Working |
| **Deezer** | Medium | Good international | Working |
| **MusicBrainz** | Medium | Community-curated | Working |
| **SoundCloud** | Low | User-uploaded, unreliable | Working |
| **AcoustID** | Backbone | Audio fingerprint → MBID | Missing — needs chromaprint |

---

## 6. Matching / Confidence Tiers

### Tier 1 — Tags present
- Search services by title + artist
- Fuzzy-match, score by field agreement
- High confidence if 3+ providers agree

### Tier 1.5 — Title cleaning (always runs first)
- Strip junk, preserve version markers (see Section 2.1)
- If result is < 2 chars → force Tier 2

### Tier 2 — Tags empty/wrong
- Generate chromaprint fingerprint
- Look up AcoustID → MusicBrainz recording ID
- Use MBID to get canonical title + artist
- Fall through to Tier 1 search with recovered identity
- Lower initial confidence; boosted if multiple providers confirm
- **Derivative check runs here** — duration/marker/artist mismatch → cap at 40%

### Tier 3 — Batch enrichment (R1.1)
- Scan all Health-flagged tracks
- Queue for Tier 1 or 2
- Background processing with progress
- All suggestions go to review UI before any writes

---

## 7. Persistence / Caching

| What | Durable Key | Fast Shortcut | Storage | Invalidation |
|---|---|---|---|---|
| Audio fingerprint | Chromaprint hash | path + mtime + size | `audio_fingerprints` | Re-fingerprint only if file content changes |
| AcoustID result | Chromaprint hash | — | `acoustid_results` | Never (fingerprint → MBID is stable) |
| Service search results | title + artist + service | — | analysis.db with TTL | 30-day TTL |
| Enrichment suggestions | file_path + provider | path + mtime | `enrichment_suggestions` | File changes or user re-runs |
| Applied enrichments | file_path + timestamp | — | `applied_enrichments` | Never (immutable audit trail) |

---

## 8. Build Order (Rust Backend)

These are dependency-ordered. Each step should be independently testable.

| # | Task | Deps | Effort | New Crate? |
|---|---|---|---|---|
| 1 | `is_effectively_empty_title()` | None | **Done** | No |
| 2 | Title cleaning function (`clean_track_title`) | None | Small (~40 lines) | No |
| 3 | Chromaprint fingerprint generation | symphonia (existing) | Medium (~100 lines) | Yes: `rusty-chromaprint` or `fpcalc` FFI |
| 4 | `audio_fingerprints` table + cache logic | Step 3 | Small (~50 lines) | No |
| 5 | AcoustID HTTP lookup + `acoustid_results` table | Step 3 | Medium (~80 lines) | Maybe: `reqwest` if doing in Rust |
| 6 | Derivative detection function | Steps 2, 5 | Small (~40 lines) | No |
| 7 | `enrichment_suggestions` table + store/retrieve | Step 5 | Small (~60 lines) | No |
| 8 | Wire `publish_tags_to_serato` + `publish_tags_to_rekordbox` from enrichment apply | Existing functions | Small (~30 lines) | No |
| 9 | `applied_enrichments` audit trail | Step 8 | Tiny (~20 lines) | No |

**Total new Rust:** ~420 lines + 1 new dependency (chromaprint)

---

## 9. New Tauri Commands Needed

```rust
// Fingerprint a single track (or batch)
#[tauri::command]
fn generate_audio_fingerprint(file_path: String) -> Result<FingerprintResult, String>;

// Look up fingerprint against AcoustID
#[tauri::command]
fn lookup_acoustid(file_path: String) -> Result<AcoustIdResult, String>;

// Get cached enrichment suggestions for a track
#[tauri::command]
fn get_enrichment_suggestions(file_path: String) -> Vec<EnrichmentSuggestion>;

// Apply enrichment to file + optionally source DBs
#[tauri::command]
fn apply_enrichment(file_path: String, fields: EnrichmentFields, targets: ApplyTargets) -> Result<ApplyResult, String>;

// Clean a title (for preview in UI)
#[tauri::command]
fn clean_track_title(title: String) -> String;
```

**Structs:**
```rust
struct FingerprintResult {
    fingerprint: String,
    duration_secs: f64,
    cached: bool,  // true if returned from cache
}

struct AcoustIdResult {
    mbid: Option<String>,
    matched_title: Option<String>,
    matched_artist: Option<String>,
    matched_duration_secs: Option<f64>,
    confidence: f64,
    is_derivative: bool,          // true if derivative signals detected
    reference_title: Option<String>,  // original track if derivative
    reference_artist: Option<String>,
}

struct EnrichmentSuggestion {
    field: String,          // "title", "artist", "album", etc.
    current_value: String,
    suggested_value: String,
    source_provider: String,
    confidence: f64,
    is_derivative_match: bool,
}

struct ApplyTargets {
    file_tags: bool,
    serato_db: bool,
    rekordbox_db: bool,
}
```

---

## 10. What This Does NOT Cover (Separate Work)

- Full batch enrichment UI (R1.1)
- Beatport / Beatsource API integration (R1.1)
- ANLZ file reading (separate R1 track — waveforms, cues, beat grids)
- Consolidation path updates (separate R1 track)
- Duplicate cleanup rb DB swap (separate R1 track — 1-line fix)
- Missing Files relocate action (separate R1 track)
- Sync Conflicts resolve action (separate R1 track)

---

## 11. Success Criteria

After this work is complete:

1. A track titled "Track 1" with no artist shows up in Missing Tags (**done**)
2. That track can be fingerprinted and identified from its audio
3. If the track is "Strobe (DJ Edit)", it is NOT renamed to "Strobe"
4. User sees a before/after diff with confidence scores and provider attribution
5. User explicitly applies changes to file tags, rb DB, and/or Serato DB
6. Suggestions persist across relaunch
7. Re-fingerprinting is skipped for unchanged files
8. Every write is previewed and confirmed — no silent overwrites
