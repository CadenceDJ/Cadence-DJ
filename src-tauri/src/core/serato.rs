//! Serato binary format parsing and building.
//!
//! Pure functions for reading and writing Serato's proprietary binary formats:
//! database V2, session history files, and .crate files.
//! No shared state dependencies — all functions take paths/data and return results.

use std::collections::{HashMap, HashSet};

use super::utils::normalize_path;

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
pub fn decode_utf16be(bytes: &[u8]) -> String {
    let words: Vec<u16> = bytes
        .chunks_exact(2)
        .map(|b| u16::from_be_bytes([b[0], b[1]]))
        .collect();
    String::from_utf16_lossy(&words)
        .trim_matches('\0')
        .to_string()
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
pub fn parse_serato_main_db(path: &str) -> HashMap<String, TopTrack> {
    let data = match std::fs::read(path) {
        Ok(d) => d,
        Err(e) => {
            eprintln!("[serato] Failed to read database at {}: {}", path, e);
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
            let tlen =
                u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
            if tlen == 0 {
                j += 8;
                continue;
            }
            let val = &data[(j + 8)..(j + 8 + tlen).min(end)];
            match tag {
                b"pfil" => {
                    let mut fp = decode_utf16be(val);
                    if !fp.starts_with('/') {
                        fp.insert(0, '/');
                    }
                    file = fp;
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
            eprintln!(
                "[serato] Failed to read session file at {}: {}",
                path, e
            );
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
        let length =
            u32::from_be_bytes(data[i + 4..i + 8].try_into().unwrap_or([0; 4])) as usize;
        if length == 0 {
            i += 8;
            continue;
        }
        let inner = &data[(i + 8)..(i + 8 + length).min(data.len())];
        if tag == b"oent" {
            let mut j = 0usize;
            while j + 8 <= inner.len() {
                let t2 = &inner[j..j + 4];
                let l2 = u32::from_be_bytes(
                    inner[j + 4..j + 8].try_into().unwrap_or([0; 4]),
                ) as usize;
                if l2 == 0 {
                    j += 8;
                    continue;
                }
                if t2 == b"adat" {
                    let adat = &inner[(j + 8)..(j + 8 + l2).min(inner.len())];
                    let mut k = 0usize;
                    while k + 8 <= adat.len() {
                        let fid = u32::from_be_bytes(
                            adat[k..k + 4].try_into().unwrap_or([0; 4]),
                        );
                        let flen = u32::from_be_bytes(
                            adat[k + 4..k + 8].try_into().unwrap_or([0; 4]),
                        ) as usize;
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
            let tlen =
                u32::from_be_bytes(data[j + 4..j + 8].try_into().unwrap_or([0; 4])) as usize;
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
            let tlen = u32::from_be_bytes(
                block_data[j + 4..j + 8].try_into().unwrap_or([0; 4]),
            ) as usize;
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
