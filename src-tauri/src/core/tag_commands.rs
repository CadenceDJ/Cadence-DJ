//! Tag write pipeline — extracted from lib.rs.
//!
//! Contains batch_write_tags_inner, publish_tags_to_serato inner logic,
//! rewrite_serato_tags binary rewriter, and shared types.

use std::collections::HashSet;
use super::config::{rb_dir, serato_dir};
use super::utils::normalize_path;

// ── Types ───────────────────────────────────────────────────────

#[derive(serde::Deserialize)]
pub struct BatchTagEdit {
    pub file_paths: Vec<String>,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub genre: Option<String>,
    pub bpm: Option<String>,
    pub key: Option<String>,
    pub comment: Option<String>,
    pub label: Option<String>,
    pub remixer: Option<String>,
    pub year: Option<String>,
    pub rating: Option<u32>,
}

#[derive(serde::Serialize)]
pub struct BatchTagResult {
    pub succeeded: usize,
    pub failed: Vec<String>,
    pub errors: Vec<String>,
}

#[derive(serde::Deserialize)]
pub struct PublishTagsRequest {
    pub file_paths: Vec<String>,
    pub title: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    pub genre: Option<String>,
    pub bpm: Option<String>,
    pub key: Option<String>,
    pub comment: Option<String>,
    pub label: Option<String>,
    pub remixer: Option<String>,
    pub year: Option<String>,
    pub rating: Option<u32>,
}

#[derive(serde::Serialize)]
pub struct PublishTagsResult {
    pub updated: usize,
    pub not_found: usize,
    pub errors: Vec<String>,
}

// ── Serato Binary Tag Rewriting ─────────────────────────────────

/// Rewrite metadata sub-tags inside otrk blocks for tracks matching given file paths.
pub fn rewrite_serato_tags(
    data: &[u8],
    paths_set: &HashSet<String>,
    request: &PublishTagsRequest,
) -> (Vec<u8>, usize) {
    // encode_utf16be/decode_utf16be used via crate::core::serato:: paths below

    let mut result = data.to_vec();
    let mut updated = 0usize;

    // otrk blocks: tag = "otrk", header at offset 0-3, len at 4-7 (big-endian)
    let mut offset = 0;
    while offset + 8 < result.len() {
        let tag = &result[offset..offset + 4];
        if tag != b"otrk" {
            offset += 1;
            continue;
        }
        let block_len = u32::from_be_bytes(
            result[offset + 4..offset + 8].try_into().unwrap_or([0; 4])
        ) as usize;
        if block_len == 0 || offset + 8 + block_len > result.len() {
            offset += 1;
            continue;
        }

        let block_start = offset + 8;
        let block_end = block_start + block_len;

        // Find the file path inside this otrk block (pfil sub-tag)
        let track_path = find_subtag_value(&result[block_start..block_end], b"pfil");
        let normalized = normalize_path(&track_path);

        if !paths_set.contains(&normalized) {
            offset = block_end;
            continue;
        }

        // Rewrite requested sub-tags within this otrk block
        let tag_map: &[(&[u8; 4], &Option<String>)] = &[
            (b"tsng", &request.title),
            (b"tart", &request.artist),
            (b"talb", &request.album),
            (b"tgen", &request.genre),
            (b"tbpm", &request.bpm),
            (b"tkey", &request.key),
            (b"tcmt", &request.comment),
            (b"tlbl", &request.label),
            (b"trmx", &request.remixer),
            (b"ttyr", &request.year),
        ];

        let mut block_data = result[block_start..block_end].to_vec();
        let mut any_changed = false;

        for (sub_tag, value_opt) in tag_map {
            if let Some(value) = value_opt {
                if replace_subtag_value(&mut block_data, **sub_tag, value) {
                    any_changed = true;
                }
            }
        }

        if any_changed {
            // Update block length
            let new_len = block_data.len() as u32;
            result[offset + 4..offset + 8].copy_from_slice(&new_len.to_be_bytes());
            // Replace block content
            result.splice(block_start..block_end, block_data);
            updated += 1;
        }

        offset = block_start + result[offset + 4..offset + 8]
            .try_into()
            .map(u32::from_be_bytes)
            .unwrap_or(0) as usize;
    }

    (result, updated)
}

/// Find a UTF-16BE sub-tag value within an otrk block.
fn find_subtag_value(block: &[u8], tag: &[u8; 4]) -> String {
    let mut off = 0;
    while off + 8 < block.len() {
        if &block[off..off + 4] == tag {
            let sub_len = u32::from_be_bytes(
                block[off + 4..off + 8].try_into().unwrap_or([0; 4])
            ) as usize;
            if sub_len > 0 && off + 8 + sub_len <= block.len() {
                return crate::core::serato::decode_utf16be(&block[off + 8..off + 8 + sub_len]);
            }
        }
        // Advance: try to read sub-tag length, or just skip 1 byte
        if off + 8 <= block.len() {
            let sub_len = u32::from_be_bytes(
                block[off + 4..off + 8].try_into().unwrap_or([0; 4])
            ) as usize;
            if sub_len > 0 && off + 8 + sub_len <= block.len() {
                off += 8 + sub_len;
            } else {
                off += 1;
            }
        } else {
            break;
        }
    }
    String::new()
}

/// Replace a UTF-16BE sub-tag value. Returns true if replaced.
fn replace_subtag_value(block: &mut Vec<u8>, tag: [u8; 4], new_value: &str) -> bool {
    let new_encoded = crate::core::serato::encode_utf16be(new_value);
    let mut off = 0;
    while off + 8 < block.len() {
        if block[off..off + 4] == tag {
            let old_len = u32::from_be_bytes(
                block[off + 4..off + 8].try_into().unwrap_or([0; 4])
            ) as usize;
            if off + 8 + old_len <= block.len() {
                // Replace: update length + content
                let new_len = new_encoded.len() as u32;
                block[off + 4..off + 8].copy_from_slice(&new_len.to_be_bytes());
                block.splice(off + 8..off + 8 + old_len, new_encoded.iter().copied());
                return true;
            }
        }
        if off + 8 <= block.len() {
            let sub_len = u32::from_be_bytes(
                block[off + 4..off + 8].try_into().unwrap_or([0; 4])
            ) as usize;
            if sub_len > 0 && off + 8 + sub_len <= block.len() {
                off += 8 + sub_len;
            } else {
                off += 1;
            }
        } else {
            break;
        }
    }
    false
}

// ── Publish to Serato ───────────────────────────────────────────

pub fn publish_tags_to_serato_inner(request: &PublishTagsRequest) -> Result<PublishTagsResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let db_path = format!("{}/database V2", serato_dir(&home));

    if !std::path::Path::new(&db_path).exists() {
        return Err("Serato database not found".to_string());
    }

    crate::core::backup::backup_serato(&home)
        .map_err(|e| format!("Backup failed — aborting: {}", e))?;

    let data = std::fs::read(&db_path)
        .map_err(|e| format!("Failed to read Serato database: {}", e))?;

    let paths_set: HashSet<String> = request.file_paths.iter().map(|p| normalize_path(p)).collect();
    let (new_data, updated) = rewrite_serato_tags(&data, &paths_set, request);

    if updated > 0 {
        let tmp_path = format!("{}.tmp", db_path);
        std::fs::write(&tmp_path, &new_data)
            .and_then(|_| std::fs::rename(&tmp_path, &db_path))
            .map_err(|e| {
                let _ = std::fs::remove_file(&tmp_path);
                format!("Failed to write Serato database: {}", e)
            })?;
    }

    let not_found = paths_set.len().saturating_sub(updated);
    let mut errors: Vec<String> = Vec::new();
    if request.rating.is_some() {
        errors.push("Rating not supported in Serato database".to_string());
    }
    Ok(PublishTagsResult { updated, not_found, errors })
}

// ── Publish to Rekordbox ────────────────────────────────────────

pub fn publish_tags_to_rekordbox_inner(request: &PublishTagsRequest) -> Result<PublishTagsResult, String> {
    let home = std::env::var("HOME").unwrap_or_default();
    let master_db = format!("{}/master.db", rb_dir(&home));

    if !std::path::Path::new(&master_db).exists() {
        return Err("Rekordbox master.db not found".to_string());
    }

    crate::core::backup::backup_rekordbox(&home)
        .map_err(|e| format!("Backup failed — aborting: {}", e))?;

    let paths_set: HashSet<String> = request.file_paths.iter().map(|p| normalize_path(p)).collect();
    let errors: Vec<String> = Vec::new();
    let now = crate::rb_datetime_now();

    let conn = crate::open_rb_master_db_readwrite(&master_db)
        .map_err(|e| format!("Cannot open master.db for write: {}", e))?;

    conn.execute("BEGIN", []).map_err(|e| format!("begin: {}", e))?;

    // FK lookup inserts
    if let Some(ref v) = request.artist {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v)?; }
    }
    if let Some(ref v) = request.album {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdAlbum", "Name", v)?; }
    }
    if let Some(ref v) = request.genre {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdGenre", "Name", v)?; }
    }
    if let Some(ref v) = request.key {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdKey", "ScaleName", v)?; }
    }
    if let Some(ref v) = request.label {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdLabel", "Name", v)?; }
    }
    if let Some(ref v) = request.remixer {
        if !v.is_empty() { crate::ensure_rb_lookup_param(&conn, "djmdArtist", "Name", v)?; }
    }

    let mut updated_count = 0usize;
    for p in &paths_set {
        let mut set_parts: Vec<String> = Vec::new();
        let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
        let mut idx = 1usize;

        if let Some(ref v) = request.title {
            set_parts.push(format!("Title = ?{}", idx));
            params.push(Box::new(v.clone())); idx += 1;
        }
        if let Some(ref v) = request.bpm {
            let bpm_val: f64 = v.parse::<f64>().unwrap_or(0.0) * 100.0;
            set_parts.push(format!("BPM = ?{}", idx));
            params.push(Box::new(bpm_val)); idx += 1;
        }
        if let Some(ref v) = request.comment {
            set_parts.push(format!("Commnt = ?{}", idx));
            params.push(Box::new(v.clone())); idx += 1;
        }
        if let Some(ref v) = request.year {
            let yr: i64 = v.parse::<i64>().unwrap_or(0);
            set_parts.push(format!("ReleaseYear = ?{}", idx));
            params.push(Box::new(yr)); idx += 1;
        }
        if let Some(rating) = request.rating {
            set_parts.push(format!("Rating = ?{}", idx));
            params.push(Box::new(rating as i64)); idx += 1;
        }

        // FK fields
        for (field_opt, col, table, name_col) in &[
            (&request.artist, "ArtistID", "djmdArtist", "Name"),
            (&request.album, "AlbumID", "djmdAlbum", "Name"),
            (&request.genre, "GenreID", "djmdGenre", "Name"),
            (&request.key, "KeyID", "djmdKey", "ScaleName"),
            (&request.label, "LabelID", "djmdLabel", "Name"),
            (&request.remixer, "RemixerID", "djmdArtist", "Name"),
        ] {
            if let Some(ref v) = field_opt {
                if v.is_empty() {
                    set_parts.push(format!("{} = ''", col));
                } else {
                    set_parts.push(format!("{} = COALESCE((SELECT ID FROM {} WHERE {} = ?{} LIMIT 1), {})", col, table, name_col, idx, col));
                    params.push(Box::new(v.clone())); idx += 1;
                }
            }
        }

        if set_parts.is_empty() { continue; }

        set_parts.push(format!("updated_at = ?{}", idx));
        params.push(Box::new(now.clone())); idx += 1;

        let sql = format!(
            "UPDATE djmdContent SET {} WHERE FolderPath = ?{} COLLATE NOCASE",
            set_parts.join(", "), idx
        );
        params.push(Box::new(p.clone()));
        let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|b| b.as_ref()).collect();
        match conn.execute(&sql, param_refs.as_slice()) {
            Ok(n) => updated_count += n,
            Err(e) => {
                conn.execute("ROLLBACK", []).ok();
                return Err(format!("Rekordbox publish failed: {}", e));
            }
        }
    }

    conn.execute("COMMIT", []).map_err(|e| format!("commit: {}", e))?;

    let updated = updated_count.min(paths_set.len());
    crate::clear_rb_cache();

    let not_found = paths_set.len().saturating_sub(updated);
    Ok(PublishTagsResult { updated, not_found, errors })
}

#[cfg(test)]
mod tests {
    use super::*;

    // Helper: build a minimal otrk block with one sub-tag
    fn make_otrk_block(sub_tag: &[u8; 4], value: &str) -> Vec<u8> {
        let encoded = crate::core::serato::encode_utf16be(value);
        let sub_len = encoded.len() as u32;
        // sub-tag: 4 bytes tag + 4 bytes length + encoded value
        let sub_block_len = 4 + 4 + encoded.len();
        // otrk: 4 bytes "otrk" + 4 bytes block length + sub-block
        let mut data = Vec::new();
        data.extend_from_slice(b"otrk");
        data.extend_from_slice(&(sub_block_len as u32).to_be_bytes());
        data.extend_from_slice(sub_tag);
        data.extend_from_slice(&sub_len.to_be_bytes());
        data.extend(&encoded);
        data
    }

    // Helper: build otrk with pfil (file path) + one metadata sub-tag
    fn make_otrk_with_path(path: &str, sub_tag: &[u8; 4], value: &str) -> Vec<u8> {
        let path_encoded = crate::core::serato::encode_utf16be(path);
        let value_encoded = crate::core::serato::encode_utf16be(value);

        let mut block_content = Vec::new();
        // pfil sub-tag
        block_content.extend_from_slice(b"pfil");
        block_content.extend_from_slice(&(path_encoded.len() as u32).to_be_bytes());
        block_content.extend(&path_encoded);
        // metadata sub-tag
        block_content.extend_from_slice(sub_tag);
        block_content.extend_from_slice(&(value_encoded.len() as u32).to_be_bytes());
        block_content.extend(&value_encoded);

        let mut data = Vec::new();
        data.extend_from_slice(b"otrk");
        data.extend_from_slice(&(block_content.len() as u32).to_be_bytes());
        data.extend(&block_content);
        data
    }

    #[test]
    fn test_serato_rewrite_title_roundtrip() {
        let data = make_otrk_with_path("/Music/test.mp3", b"tsng", "Old Title");

        let paths = std::collections::HashSet::from([normalize_path("/Music/test.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/test.mp3".into()],
            title: Some("New Title".into()),
            artist: None, album: None, genre: None, bpm: None, key: None,
            comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 1, "should update 1 track");

        // Read back the tsng value from the rewritten data
        let block_len = u32::from_be_bytes(result[4..8].try_into().unwrap()) as usize;
        let block = &result[8..8 + block_len];
        let title = find_subtag_value(block, b"tsng");
        assert_eq!(title, "New Title");
    }

    #[test]
    fn test_serato_rewrite_artist_roundtrip() {
        let data = make_otrk_with_path("/Music/track.mp3", b"tart", "Old Artist");

        let paths = std::collections::HashSet::from([normalize_path("/Music/track.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/track.mp3".into()],
            title: None,
            artist: Some("DJ Shadow".into()),
            album: None, genre: None, bpm: None, key: None,
            comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 1);

        let block_len = u32::from_be_bytes(result[4..8].try_into().unwrap()) as usize;
        let block = &result[8..8 + block_len];
        let artist = find_subtag_value(block, b"tart");
        assert_eq!(artist, "DJ Shadow");
    }

    #[test]
    fn test_serato_rewrite_bpm_and_genre_roundtrip() {
        // Build otrk with pfil + tbpm + tgen
        let path_enc = crate::core::serato::encode_utf16be("/Music/multi.mp3");
        let bpm_enc = crate::core::serato::encode_utf16be("128.00");
        let gen_enc = crate::core::serato::encode_utf16be("Techno");

        let mut block = Vec::new();
        block.extend_from_slice(b"pfil");
        block.extend_from_slice(&(path_enc.len() as u32).to_be_bytes());
        block.extend(&path_enc);
        block.extend_from_slice(b"tbpm");
        block.extend_from_slice(&(bpm_enc.len() as u32).to_be_bytes());
        block.extend(&bpm_enc);
        block.extend_from_slice(b"tgen");
        block.extend_from_slice(&(gen_enc.len() as u32).to_be_bytes());
        block.extend(&gen_enc);

        let mut data = Vec::new();
        data.extend_from_slice(b"otrk");
        data.extend_from_slice(&(block.len() as u32).to_be_bytes());
        data.extend(&block);

        let paths = std::collections::HashSet::from([normalize_path("/Music/multi.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/multi.mp3".into()],
            title: None, artist: None, album: None,
            genre: Some("House".into()),
            bpm: Some("130.00".into()),
            key: None, comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 1);

        let bl = u32::from_be_bytes(result[4..8].try_into().unwrap()) as usize;
        let rb = &result[8..8 + bl];
        assert_eq!(find_subtag_value(rb, b"tbpm"), "130.00");
        assert_eq!(find_subtag_value(rb, b"tgen"), "House");
        // pfil should be unchanged
        assert_eq!(find_subtag_value(rb, b"pfil"), "/Music/multi.mp3");
    }

    #[test]
    fn test_serato_rewrite_no_match_unchanged() {
        let data = make_otrk_with_path("/Music/other.mp3", b"tsng", "Original");

        let paths = std::collections::HashSet::from([normalize_path("/Music/nonexistent.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/nonexistent.mp3".into()],
            title: Some("Changed".into()),
            artist: None, album: None, genre: None, bpm: None, key: None,
            comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 0, "should not update non-matching track");
        assert_eq!(result, data, "data should be unchanged");
    }

    #[test]
    fn test_serato_rewrite_key_roundtrip() {
        let data = make_otrk_with_path("/Music/keyed.mp3", b"tkey", "Am");

        let paths = std::collections::HashSet::from([normalize_path("/Music/keyed.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/keyed.mp3".into()],
            title: None, artist: None, album: None, genre: None, bpm: None,
            key: Some("Cm".into()),
            comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 1);

        let bl = u32::from_be_bytes(result[4..8].try_into().unwrap()) as usize;
        let rb = &result[8..8 + bl];
        assert_eq!(find_subtag_value(rb, b"tkey"), "Cm");
    }

    #[test]
    fn test_serato_rewrite_unicode_roundtrip() {
        let data = make_otrk_with_path("/Music/日本語.mp3", b"tsng", "元のタイトル");

        let paths = std::collections::HashSet::from([normalize_path("/Music/日本語.mp3")]);
        let request = PublishTagsRequest {
            file_paths: vec!["/Music/日本語.mp3".into()],
            title: Some("新しいタイトル".into()),
            artist: None, album: None, genre: None, bpm: None, key: None,
            comment: None, label: None, remixer: None, year: None, rating: None,
        };

        let (result, updated) = rewrite_serato_tags(&data, &paths, &request);
        assert_eq!(updated, 1);

        let bl = u32::from_be_bytes(result[4..8].try_into().unwrap()) as usize;
        let rb = &result[8..8 + bl];
        assert_eq!(find_subtag_value(rb, b"tsng"), "新しいタイトル");
    }
}
