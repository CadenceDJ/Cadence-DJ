//! Serato binary format parsing and building.
//!
//! Pure functions for reading and writing Serato's proprietary binary formats:
//! database V2, session history files, and .crate files.
//! No shared state dependencies — all functions take paths/data and return results.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};

use super::utils::normalize_path;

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
            // Skip /Volumes/Macintosh HD — it's a symlink to the boot volume,
            // already covered by the ~/Music/_Serato_ path above. Including it
            // would produce duplicate entries for tracks on the boot drive.
            // Matches the same skip in scan_for_file (lib.rs).
            if vol == std::path::Path::new("/Volumes/Macintosh HD") {
                continue;
            }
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

/// Walk every `.crate` file under a Serato library's `Subcrates/` directory
/// and return the union of all `ptrk` paths they reference. Crate-only paths
/// (referenced by a crate but absent from `database V2`) are how Serato
/// surfaces tracks that have been removed-from-DB-but-kept-in-a-crate, or
/// imported into a crate without being added to the main library — these
/// commonly become the bulk of "missing" entries Serato shows in its UI.
///
/// Paths are decoded relative to `volume_root`, mirroring the `pfil`
/// convention. (Boot DB → `/`; external drive DB → `/Volumes/<DRIVE>`.)
pub fn collect_crate_track_paths(subcrates_dir: &Path, volume_root: &Path) -> HashSet<String> {
    let mut paths = HashSet::new();
    let entries = match std::fs::read_dir(subcrates_dir) {
        Ok(e) => e,
        Err(_) => return paths,
    };
    for entry in entries.flatten() {
        let p = entry.path();
        if p.extension().and_then(|s| s.to_str()) != Some("crate") {
            continue;
        }
        let crate_path = match p.to_str() {
            Some(s) => s,
            None => continue,
        };
        for raw in parse_serato_crate_raw(crate_path) {
            let resolved = decode_pfil_path(&raw, volume_root)
                .to_string_lossy()
                .into_owned();
            paths.insert(resolved);
        }
    }
    paths
}

/// Like `parse_serato_crate` but returns raw `ptrk` strings without prepending `/`.
/// Use with `decode_pfil_path` so the volume root is honored correctly.
pub fn parse_serato_crate_raw(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };
    let mut tracks = Vec::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        if &data[i..i + 4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 {
            i += 8;
            continue;
        }
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;
        while j + 8 <= end {
            let tag = &data[j..j + 4];
            let tlen = u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            if tag == b"ptrk" {
                tracks.push(decode_utf16be(val));
            }
            j += 8 + tlen;
        }
        i = end;
    }
    tracks
}

/// A track parsed from Serato's database V2 binary format.
#[derive(serde::Serialize, Clone)]
pub struct TopTrack {
    pub title: String,
    pub artist: String,
    pub bpm: String,
    pub key: String,
    pub genre: String,
    pub play_count: u32,
    pub file_path: String,
}

// ── Encoding helpers ────────────────────────────────────────────

/// Decode a UTF-16 Big Endian byte sequence to a Rust String.
///
/// Single-pass decoder: pushes chars directly into the output to avoid the
/// double allocation (`Vec<u16>` + trimmed clone) the naive form does.
/// Skips NUL words inline (Serato pads with trailing NULs and never embeds
/// real NULs in valid paths). Replaces invalid surrogate pairs with U+FFFD
/// to match `String::from_utf16_lossy` semantics for the inputs we see.
pub fn decode_utf16be(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() / 2);
    let mut i = 0usize;
    while i + 1 < bytes.len() {
        let unit = u16::from_be_bytes([bytes[i], bytes[i + 1]]);
        i += 2;
        if unit == 0 {
            continue;
        }
        if (0xD800..=0xDBFF).contains(&unit) {
            // High surrogate — peek (don't consume) the next word so a
            // non-low-surrogate follower can still be decoded normally.
            if i + 1 < bytes.len() {
                let low = u16::from_be_bytes([bytes[i], bytes[i + 1]]);
                if (0xDC00..=0xDFFF).contains(&low) {
                    i += 2; // consume the low surrogate
                    let cp = 0x10000
                        + (((unit as u32 - 0xD800) << 10) | (low as u32 - 0xDC00));
                    if let Some(c) = char::from_u32(cp) {
                        out.push(c);
                    } else {
                        out.push('\u{FFFD}');
                    }
                    continue;
                }
            }
            // Lone high surrogate, or no follower at all.
            out.push('\u{FFFD}');
        } else if (0xDC00..=0xDFFF).contains(&unit) {
            // Stray low surrogate.
            out.push('\u{FFFD}');
        } else {
            out.push(char::from_u32(unit as u32).unwrap_or('\u{FFFD}'));
        }
    }
    out
}

/// Encode a Rust string to UTF-16 Big Endian bytes with null terminator.
pub fn encode_utf16be(s: &str) -> Vec<u8> {
    let mut buf = Vec::new();
    for unit in s.encode_utf16() {
        buf.extend_from_slice(&unit.to_be_bytes());
    }
    buf.push(0);
    buf.push(0);
    buf
}

// ── Database V2 parsing ─────────────────────────────────────────

/// Parse Serato's main database V2 binary file into a track map.
/// Returns a HashMap of file_path → TopTrack.
pub fn parse_serato_main_db(db: &SeratoDb) -> HashMap<String, TopTrack> {
    let data = match std::fs::read(&db.db_path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read database at {}: {}", db.db_path.display(), e);
            return HashMap::new();
        }
    };
    let mut tracks: HashMap<String, TopTrack> = HashMap::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        if &data[i..i + 4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 {
            i += 8;
            continue;
        }
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;
        let mut file = String::new();
        let mut title = String::new();
        let mut artist = String::new();
        let mut bpm = String::new();
        let mut key = String::new();
        let mut genre = String::new();
        while j + 8 <= end {
            let tag = &data[j..j + 4];
            let tlen = u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            match tag {
                b"pfil" => {
                    let raw = decode_utf16be(val);
                    file = decode_pfil_path(&raw, &db.volume_root)
                        .to_string_lossy()
                        .into_owned();
                }
                b"tsng" => title = decode_utf16be(val),
                b"tart" => artist = decode_utf16be(val),
                b"tbpm" => bpm = decode_utf16be(val),
                b"tkey" => key = decode_utf16be(val),
                b"tgen" => genre = decode_utf16be(val),
                _ => {}
            }
            j += 8 + tlen;
        }
        if !file.is_empty() {
            tracks.insert(
                file.clone(),
                TopTrack {
                    title,
                    artist,
                    bpm,
                    key,
                    genre,
                    play_count: 0,
                    file_path: file,
                },
            );
        }
        i = end;
    }
    tracks
}

// ── Session history parsing ─────────────────────────────────────

/// Parse a Serato session history file to extract played track paths.
pub fn parse_serato_session(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read session file at {}: {}", path, e);
            return vec![];
        }
    };
    let mut played = Vec::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        let tag = &data[i..i + 4];
        let length = u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if length == 0 {
            i += 8;
            continue;
        }
        let inner = &data[(i + 8)..(i + 8 + length).min(data.len())];
        if tag == b"oent" {
            let mut j = 0usize;
            while j + 8 <= inner.len() {
                let t2 = &inner[j..j + 4];
                let l2 =
                    u32::from_be_bytes(inner[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
                if l2 == 0 {
                    j += 8;
                    continue;
                }
                if t2 == b"adat" {
                    let adat = &inner[(j + 8)..(j + 8 + l2).min(inner.len())];
                    let mut k = 0usize;
                    while k + 8 <= adat.len() {
                        let fid = u32::from_be_bytes(adat[k..k + 4].try_into().unwrap_or([0; 4]));
                        let flen =
                            u32::from_be_bytes(adat[k + 4..k + 8].try_into().unwrap_or([0; 4]))
                                as usize;
                        if flen == 0 {
                            k += 8;
                            continue;
                        }
                        let fval = &adat[(k + 8)..(k + 8 + flen).min(adat.len())];
                        if fid == 0x02 {
                            let fp = decode_utf16be(fval);
                            if !fp.is_empty() {
                                played.push(fp);
                            }
                            break;
                        }
                        k += 8 + flen;
                    }
                }
                j += 8 + l2;
            }
        }
        i += 8 + length;
    }
    played
}

/// Count play occurrences across all Serato session history files.
pub fn count_serato_plays(sessions_dir: &str) -> HashMap<String, u32> {
    let mut counts: HashMap<String, u32> = HashMap::new();
    let read_dir = match std::fs::read_dir(sessions_dir) {
        Ok(d) => d,
        Err(e) => {
            eprintln!(
                "[serato] Failed to read sessions directory {}: {}",
                sessions_dir, e
            );
            return counts;
        }
    };
    for entry in read_dir.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) == Some("session") {
            for fp in parse_serato_session(&path.to_string_lossy()) {
                let normalized = super::utils::normalize_path(&fp);
                if !normalized.is_empty() {
                    *counts.entry(normalized).or_insert(0) += 1;
                }
            }
        }
    }
    counts
}

/// Count tracks in a Serato database V2 file by counting otrk blocks.
pub fn count_serato_tracks(db_path: &str) -> usize {
    std::fs::read(db_path)
        .map(|bytes| bytes.windows(4).filter(|w| *w == b"otrk").count())
        .unwrap_or(0)
}

// ── Crate parsing ───────────────────────────────────────────────

/// Parse a Serato .crate file to extract track file paths.
pub fn parse_serato_crate(path: &str) -> Vec<String> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(_) => return vec![],
    };
    let mut tracks = Vec::new();
    let mut i = 0usize;
    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        if &data[i..i + 4] != b"otrk" {
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 {
            i += 8;
            continue;
        }
        let end = (i + 8 + block_len).min(data.len());
        let mut j = i + 8;
        while j + 8 <= end {
            let tag = &data[j..j + 4];
            let tlen = u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            if tag == b"ptrk" {
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                tracks.push(fp);
            }
            j += 8 + tlen;
        }
        i = end;
    }
    tracks
}

// ── Block manipulation ──────────────────────────────────────────

/// Remove otrk blocks from Serato binary data whose path matches any in `paths_to_remove`.
/// Returns (new_data, removed_count).
pub fn remove_otrk_blocks(
    data: &[u8],
    paths_to_remove: &HashSet<String>,
    path_tag: &[u8],
) -> (Vec<u8>, usize) {
    let mut result = Vec::with_capacity(data.len());
    let mut removed = 0usize;
    let mut first_otrk = None;
    {
        let mut scan = 0;
        while scan + 8 <= data.len() {
            if &data[scan..scan + 4] == b"otrk" {
                first_otrk = Some(scan);
                break;
            }
            scan += 1;
        }
    }
    let mut i = if let Some(start) = first_otrk {
        result.extend_from_slice(&data[..start]);
        start
    } else {
        return (data.to_vec(), 0);
    };

    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        if &data[i..i + 4] != b"otrk" {
            result.push(data[i]);
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 {
            result.extend_from_slice(&data[i..i + 8]);
            i += 8;
            continue;
        }
        let end = (i + 8 + block_len).min(data.len());
        let block_data = &data[i..end];

        let mut file_path = String::new();
        let mut j = 8;
        while j + 8 <= block_data.len() {
            let tag = &block_data[j..j + 4];
            let tlen =
                u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val = &block_data[(j + 8)..(j + 8 + tlen).min(block_data.len())];
            if tag == path_tag {
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                file_path = fp;
                break;
            }
            j += 8 + tlen;
        }

        let normalized = normalize_path(&file_path);
        if paths_to_remove.contains(&normalized) {
            removed += 1;
        } else {
            result.extend_from_slice(block_data);
        }
        i = end;
    }
    if i < data.len() {
        result.extend_from_slice(&data[i..]);
    }
    (result, removed)
}

/// Tally of changes applied by `substitute_or_remove_otrk_blocks`.
#[derive(Debug, Default, Clone, Copy)]
pub struct OtrkSubstituteResult {
    /// Blocks dropped because their path was in `paths_to_remove` and had no substitute.
    pub removed: usize,
    /// Blocks rewritten to point at a kept track via the substitutes map.
    pub substituted: usize,
    /// Substitute candidates dropped because the kept path was already present in this file.
    pub deduped: usize,
}

/// Substitute-aware variant of `remove_otrk_blocks` for C-14 playlist preservation.
///
/// For each otrk block whose path normalizes into the substitutes map, the
/// path tag (`pfil` or `ptrk`) is rewritten to point at the kept track so
/// crate placement survives duplicate cleanup. If the kept path already
/// appears in the same file (either as its own original block or as an
/// earlier substituted block), the candidate is dropped (dedup).
///
/// Blocks whose path is in `paths_to_remove` and NOT in `substitutes` fall
/// through to the existing remove-block behavior. Blocks unrelated to either
/// set are emitted unchanged.
pub fn substitute_or_remove_otrk_blocks(
    data: &[u8],
    paths_to_remove: &HashSet<String>,
    substitutes: &HashMap<String, String>,
    path_tag: &[u8],
) -> (Vec<u8>, OtrkSubstituteResult) {
    let mut result = Vec::with_capacity(data.len());
    let mut summary = OtrkSubstituteResult::default();
    let mut seen: HashSet<String> = HashSet::new();

    let mut first_otrk = None;
    {
        let mut scan = 0;
        while scan + 8 <= data.len() {
            if &data[scan..scan + 4] == b"otrk" {
                first_otrk = Some(scan);
                break;
            }
            scan += 1;
        }
    }
    let mut i = if let Some(start) = first_otrk {
        result.extend_from_slice(&data[..start]);
        start
    } else {
        return (data.to_vec(), summary);
    };

    let max_iter = data.len() + 1;
    let mut iter_count = 0usize;
    while i + 8 <= data.len() {
        iter_count += 1;
        if iter_count > max_iter {
            break;
        }
        if &data[i..i + 4] != b"otrk" {
            result.push(data[i]);
            i += 1;
            continue;
        }
        let block_len =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if block_len == 0 {
            result.extend_from_slice(&data[i..i + 8]);
            i += 8;
            continue;
        }
        let end = (i + 8 + block_len).min(data.len());
        let block_data = &data[i..end];

        let mut file_path = String::new();
        let mut path_tag_offset: Option<(usize, usize)> = None;
        let mut j = 8;
        while j + 8 <= block_data.len() {
            let tag = &block_data[j..j + 4];
            let tlen =
                u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val_end = (j + 8 + tlen).min(block_data.len());
            if tag == path_tag {
                let val = &block_data[(j + 8)..val_end];
                let mut fp = decode_utf16be(val);
                if !fp.starts_with('/') {
                    fp.insert(0, '/');
                }
                file_path = fp;
                path_tag_offset = Some((j, tlen));
                break;
            }
            j += 8 + tlen;
        }

        let normalized = normalize_path(&file_path);

        if let Some(kept) = substitutes.get(&normalized) {
            if seen.contains(kept) {
                summary.deduped += 1;
                i = end;
                continue;
            }
            if let Some((tag_off, old_tlen)) = path_tag_offset {
                let kept_strip = kept.strip_prefix('/').unwrap_or(kept);
                let new_val = encode_utf16be(kept_strip);
                let new_tlen = new_val.len();

                let payload_pre = &block_data[8..tag_off];
                let payload_post_start = tag_off + 8 + old_tlen;
                let payload_post: &[u8] = if payload_post_start <= block_data.len() {
                    &block_data[payload_post_start..]
                } else {
                    &[]
                };
                let new_payload_len = payload_pre.len() + 8 + new_tlen + payload_post.len();

                result.extend_from_slice(b"otrk");
                result.extend_from_slice(&(new_payload_len as u32).to_be_bytes());
                result.extend_from_slice(payload_pre);
                result.extend_from_slice(path_tag);
                result.extend_from_slice(&(new_tlen as u32).to_be_bytes());
                result.extend_from_slice(&new_val);
                result.extend_from_slice(payload_post);

                seen.insert(kept.clone());
                summary.substituted += 1;
            } else {
                // Path tag missing — defensive fallback. Treat per removal set.
                if paths_to_remove.contains(&normalized) {
                    summary.removed += 1;
                } else {
                    result.extend_from_slice(block_data);
                }
            }
        } else if paths_to_remove.contains(&normalized) {
            summary.removed += 1;
        } else {
            result.extend_from_slice(block_data);
            if !file_path.is_empty() {
                seen.insert(normalized);
            }
        }
        i = end;
    }
    if i < data.len() {
        result.extend_from_slice(&data[i..]);
    }
    (result, summary)
}

// ── Block building ──────────────────────────────────────────────

/// Build a Serato otrk block for database V2 with track metadata.
pub fn build_serato_otrk_block(
    file_path: &str,
    title: &str,
    artist: &str,
    bpm: &str,
    key: &str,
    genre: &str,
) -> Vec<u8> {
    let mut inner = Vec::new();

    let pfil_path = if file_path.starts_with('/') {
        &file_path[1..]
    } else {
        file_path
    };
    let pfil_data = encode_utf16be(pfil_path);
    inner.extend_from_slice(b"pfil");
    inner.extend_from_slice(&(pfil_data.len() as u32).to_be_bytes());
    inner.extend_from_slice(&pfil_data);

    if !title.is_empty() {
        let data = encode_utf16be(title);
        inner.extend_from_slice(b"tsng");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }
    if !artist.is_empty() {
        let data = encode_utf16be(artist);
        inner.extend_from_slice(b"tart");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }
    if !bpm.is_empty() {
        let data = encode_utf16be(bpm);
        inner.extend_from_slice(b"tbpm");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }
    if !key.is_empty() {
        let data = encode_utf16be(key);
        inner.extend_from_slice(b"tkey");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }
    if !genre.is_empty() {
        let data = encode_utf16be(genre);
        inner.extend_from_slice(b"tgen");
        inner.extend_from_slice(&(data.len() as u32).to_be_bytes());
        inner.extend_from_slice(&data);
    }

    let mut block = Vec::with_capacity(8 + inner.len());
    block.extend_from_slice(b"otrk");
    block.extend_from_slice(&(inner.len() as u32).to_be_bytes());
    block.extend_from_slice(&inner);
    block
}

/// Build a Serato crate otrk block (uses ptrk instead of pfil).
pub fn build_serato_crate_entry(file_path: &str) -> Vec<u8> {
    let ptrk_path = if file_path.starts_with('/') {
        &file_path[1..]
    } else {
        file_path
    };
    let ptrk_data = encode_utf16be(ptrk_path);
    let inner_len = 8 + ptrk_data.len();
    let mut block = Vec::with_capacity(8 + inner_len);
    block.extend_from_slice(b"otrk");
    block.extend_from_slice(&(inner_len as u32).to_be_bytes());
    block.extend_from_slice(b"ptrk");
    block.extend_from_slice(&(ptrk_data.len() as u32).to_be_bytes());
    block.extend_from_slice(&ptrk_data);
    block
}

/// Build a new Serato .crate file with vrsn header and track entries.
pub fn build_serato_crate_file(track_paths: &[String]) -> Vec<u8> {
    let version_str = "81.0";
    let path_str = "/Serato ScratchLive Crate";
    let version_data = encode_utf16be(version_str);
    let path_data = encode_utf16be(path_str);

    let mut file = Vec::new();
    file.extend_from_slice(b"vrsn");
    let vrsn_len = version_data.len() + path_data.len();
    file.extend_from_slice(&(vrsn_len as u32).to_be_bytes());
    file.extend_from_slice(&version_data);
    file.extend_from_slice(&path_data);

    for path in track_paths {
        file.extend_from_slice(&build_serato_crate_entry(path));
    }

    file
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Walk a (header-less) sequence of otrk blocks and return decoded path-tag values.
    /// Helper so the substitute tests can assert structural correctness end-to-end.
    fn extract_paths_from_otrk_stream(data: &[u8], path_tag: &[u8]) -> Vec<String> {
        let mut out = Vec::new();
        let mut i = 0usize;
        while i + 8 <= data.len() {
            if &data[i..i + 4] != b"otrk" {
                i += 1;
                continue;
            }
            let block_len =
                u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
            let end = (i + 8 + block_len).min(data.len());
            let block_data = &data[i..end];
            let mut j = 8;
            while j + 8 <= block_data.len() {
                let tag = &block_data[j..j + 4];
                let tlen = u32::from_be_bytes(block_data[j + 4..j + 8].try_into().unwrap_or([0; 4]))
                    as usize;
                if tlen == 0 {
                    j += 8;
                    continue;
                }
                let val_end = (j + 8 + tlen).min(block_data.len());
                if tag == path_tag {
                    let val = &block_data[(j + 8)..val_end];
                    let mut fp = decode_utf16be(val);
                    if !fp.starts_with('/') {
                        fp.insert(0, '/');
                    }
                    out.push(fp);
                    break;
                }
                j += 8 + tlen;
            }
            i = end;
        }
        out
    }

    fn build_test_crate(paths: &[&str]) -> Vec<u8> {
        let mut data = Vec::new();
        for p in paths {
            data.extend_from_slice(&build_serato_crate_entry(p));
        }
        data
    }

    #[test]
    fn substitute_rewrites_path_tag_to_kept_track() {
        let data = build_test_crate(&["/a.mp3", "/b.mp3"]);
        let paths_to_remove: HashSet<String> = HashSet::new();
        let mut substitutes: HashMap<String, String> = HashMap::new();
        substitutes.insert("/a.mp3".to_string(), "/c.mp3".to_string());

        let (out, summary) =
            substitute_or_remove_otrk_blocks(&data, &paths_to_remove, &substitutes, b"ptrk");

        assert_eq!(summary.substituted, 1);
        assert_eq!(summary.removed, 0);
        assert_eq!(summary.deduped, 0);
        let paths = extract_paths_from_otrk_stream(&out, b"ptrk");
        assert_eq!(paths, vec!["/c.mp3".to_string(), "/b.mp3".to_string()]);
    }

    #[test]
    fn substitute_dedups_when_kept_already_present_earlier() {
        // Crate already contains C; a substitute A→C should NOT add a second
        // C entry — drop the candidate.
        let data = build_test_crate(&["/c.mp3", "/a.mp3", "/b.mp3"]);
        let paths_to_remove: HashSet<String> = HashSet::new();
        let mut substitutes: HashMap<String, String> = HashMap::new();
        substitutes.insert("/a.mp3".to_string(), "/c.mp3".to_string());

        let (out, summary) =
            substitute_or_remove_otrk_blocks(&data, &paths_to_remove, &substitutes, b"ptrk");

        assert_eq!(summary.substituted, 0);
        assert_eq!(summary.deduped, 1);
        let paths = extract_paths_from_otrk_stream(&out, b"ptrk");
        assert_eq!(paths, vec!["/c.mp3".to_string(), "/b.mp3".to_string()]);
    }

    #[test]
    fn unsubstituted_paths_in_removal_set_are_dropped() {
        let data = build_test_crate(&["/a.mp3", "/b.mp3"]);
        let mut paths_to_remove: HashSet<String> = HashSet::new();
        paths_to_remove.insert("/a.mp3".to_string());
        let substitutes: HashMap<String, String> = HashMap::new();

        let (out, summary) =
            substitute_or_remove_otrk_blocks(&data, &paths_to_remove, &substitutes, b"ptrk");

        assert_eq!(summary.removed, 1);
        assert_eq!(summary.substituted, 0);
        assert_eq!(summary.deduped, 0);
        let paths = extract_paths_from_otrk_stream(&out, b"ptrk");
        assert_eq!(paths, vec!["/b.mp3".to_string()]);
    }

    #[test]
    fn substitute_preserves_round_trip_decode() {
        // Round-trip: decode the rewritten block's path tag and confirm
        // it normalizes back to the kept path. Catches encoding-format drift.
        // (Inputs pre-normalized — matches production caller contract.)
        let data = build_test_crate(&["/music/track name.mp3"]);
        let mut substitutes: HashMap<String, String> = HashMap::new();
        substitutes.insert(
            "/music/track name.mp3".to_string(),
            "/music/other track.mp3".to_string(),
        );

        let (out, summary) =
            substitute_or_remove_otrk_blocks(&data, &HashSet::new(), &substitutes, b"ptrk");

        assert_eq!(summary.substituted, 1);
        let paths = extract_paths_from_otrk_stream(&out, b"ptrk");
        assert_eq!(paths, vec!["/music/other track.mp3".to_string()]);
    }

    #[test]
    fn empty_inputs_return_data_unchanged() {
        let data = build_test_crate(&["/a.mp3"]);
        let (out, summary) =
            substitute_or_remove_otrk_blocks(&data, &HashSet::new(), &HashMap::new(), b"ptrk");
        assert_eq!(summary.removed, 0);
        assert_eq!(summary.substituted, 0);
        assert_eq!(summary.deduped, 0);
        assert_eq!(out, data);
    }
}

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


#[cfg(test)]
mod crate_paths_tests {
    use super::*;
    use tempfile::tempdir;

    fn build_crate_with_ptrk(paths: &[&str]) -> Vec<u8> {
        // Each ptrk → otrk(8) + ptrk_inner. Crate-format: a series of otrk blocks each containing one ptrk tag.
        let mut out = Vec::new();
        for p in paths {
            let utf16: Vec<u8> = p.encode_utf16().flat_map(|u| u.to_be_bytes()).collect();
            let mut inner = Vec::new();
            inner.extend_from_slice(b"ptrk");
            inner.extend_from_slice(&(utf16.len() as u32).to_be_bytes());
            inner.extend_from_slice(&utf16);
            out.extend_from_slice(b"otrk");
            out.extend_from_slice(&(inner.len() as u32).to_be_bytes());
            out.extend_from_slice(&inner);
        }
        out
    }

    #[test]
    fn collects_paths_from_crate_with_volume_root() {
        let dir = tempdir().unwrap();
        let subcrates = dir.path().join("Subcrates");
        std::fs::create_dir_all(&subcrates).unwrap();
        let crate_path = subcrates.join("test.crate");
        std::fs::write(
            &crate_path,
            build_crate_with_ptrk(&["Music/A.mp3", "Music/B.mp3"]),
        )
        .unwrap();

        let paths = collect_crate_track_paths(&subcrates, std::path::Path::new("/Volumes/GIGS"));
        assert_eq!(paths.len(), 2);
        assert!(paths.contains("/Volumes/GIGS/Music/A.mp3"));
        assert!(paths.contains("/Volumes/GIGS/Music/B.mp3"));
    }

    #[test]
    fn collects_paths_from_boot_volume_crate() {
        let dir = tempdir().unwrap();
        let subcrates = dir.path().join("Subcrates");
        std::fs::create_dir_all(&subcrates).unwrap();
        let crate_path = subcrates.join("boot.crate");
        std::fs::write(
            &crate_path,
            build_crate_with_ptrk(&["Users/dj/Music/song.mp3"]),
        )
        .unwrap();

        let paths = collect_crate_track_paths(&subcrates, std::path::Path::new("/"));
        assert_eq!(paths.len(), 1);
        assert!(paths.contains("/Users/dj/Music/song.mp3"));
    }

    #[test]
    fn dedupes_paths_referenced_by_multiple_crates() {
        let dir = tempdir().unwrap();
        let subcrates = dir.path().join("Subcrates");
        std::fs::create_dir_all(&subcrates).unwrap();
        std::fs::write(
            subcrates.join("a.crate"),
            build_crate_with_ptrk(&["Music/shared.mp3"]),
        )
        .unwrap();
        std::fs::write(
            subcrates.join("b.crate"),
            build_crate_with_ptrk(&["Music/shared.mp3", "Music/unique.mp3"]),
        )
        .unwrap();

        let paths = collect_crate_track_paths(&subcrates, std::path::Path::new("/"));
        assert_eq!(paths.len(), 2);
        assert!(paths.contains("/Music/shared.mp3"));
        assert!(paths.contains("/Music/unique.mp3"));
    }

    #[test]
    fn ignores_non_crate_files_in_subcrates() {
        let dir = tempdir().unwrap();
        let subcrates = dir.path().join("Subcrates");
        std::fs::create_dir_all(&subcrates).unwrap();
        std::fs::write(subcrates.join(".DS_Store"), b"ignored").unwrap();
        std::fs::write(subcrates.join("readme.txt"), b"ignored").unwrap();
        std::fs::write(
            subcrates.join("real.crate"),
            build_crate_with_ptrk(&["Music/A.mp3"]),
        )
        .unwrap();

        let paths = collect_crate_track_paths(&subcrates, std::path::Path::new("/"));
        assert_eq!(paths.len(), 1);
        assert!(paths.contains("/Music/A.mp3"));
    }

    #[test]
    fn returns_empty_when_subcrates_dir_missing() {
        let dir = tempdir().unwrap();
        let nonexistent = dir.path().join("does_not_exist");
        let paths = collect_crate_track_paths(&nonexistent, std::path::Path::new("/"));
        assert!(paths.is_empty());
    }
}


#[cfg(test)]
mod decode_utf16be_tests {
    use super::*;

    #[test]
    fn ascii_round_trips() {
        let bytes = encode_utf16be("Hello, world!");
        // encode_utf16be appends a null terminator; decode should strip it.
        assert_eq!(decode_utf16be(&bytes), "Hello, world!");
    }

    #[test]
    fn empty_input() {
        assert_eq!(decode_utf16be(&[]), "");
    }

    #[test]
    fn unicode_outside_bmp() {
        // 🎵 (U+1F3B5 MUSICAL NOTE) — surrogate pair
        let bytes = encode_utf16be("Track 🎵 1");
        assert_eq!(decode_utf16be(&bytes), "Track 🎵 1");
    }

    #[test]
    fn embedded_nul_words_are_skipped() {
        // [A] [NUL] [B]
        let bytes = vec![0x00, 0x41, 0x00, 0x00, 0x00, 0x42];
        assert_eq!(decode_utf16be(&bytes), "AB");
    }

    #[test]
    fn lone_high_surrogate_yields_replacement() {
        // 0xD800 alone (not followed by a low surrogate) → U+FFFD
        let bytes = vec![0xD8, 0x00, 0x00, 0x41];
        assert_eq!(decode_utf16be(&bytes), "\u{FFFD}A");
    }

    #[test]
    fn lone_low_surrogate_yields_replacement() {
        // 0xDC00 alone → U+FFFD
        let bytes = vec![0xDC, 0x00, 0x00, 0x41];
        assert_eq!(decode_utf16be(&bytes), "\u{FFFD}A");
    }

    #[test]
    fn handles_typical_serato_pfil_path() {
        let path = "Users/dj/Music/Track Name (Remix) [Label].mp3";
        let bytes = encode_utf16be(path);
        assert_eq!(decode_utf16be(&bytes), path);
    }

    #[test]
    fn matches_string_from_utf16_lossy_for_valid_input() {
        // Reference impl: the old behavior.
        fn old_decode(bytes: &[u8]) -> String {
            let words: Vec<u16> = bytes.chunks_exact(2)
                .map(|b| u16::from_be_bytes([b[0], b[1]]))
                .collect();
            String::from_utf16_lossy(&words).trim_matches('\0').to_string()
        }
        for sample in [
            "ASCII only",
            "Café Münster",
            "Track 🎵 中文",
            "",
            "Just\0NUL\0separators",
        ] {
            let bytes = encode_utf16be(sample);
            // Old impl trims '\0' chars from edges only — emulate by removing
            // edge nulls in our expectation. Our new impl skips ALL NUL
            // words inline, which is stricter but matches Serato's real
            // data better (no embedded NULs in valid paths).
            let new = decode_utf16be(&bytes);
            let old = old_decode(&bytes);
            // For inputs without embedded NULs, the two must match exactly.
            if !sample.contains('\0') {
                assert_eq!(new, old, "mismatch on input: {:?}", sample);
            } else {
                // Embedded-NUL case: new strips inner NULs, old keeps them.
                assert_eq!(new, sample.replace('\0', ""));
            }
        }
    }
}
