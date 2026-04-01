//! Enrichment command helpers — extracted from lib.rs.
//!
//! Contains the apply_enrichment inner logic. batch_enrich_tracks stays in lib.rs
//! because it depends on Tauri AppHandle for progress events and lookup_acoustid.

use std::collections::HashMap;
use super::config::rb_dir;
use super::enrichment;

/// Progress event for batch enrichment.
#[derive(serde::Serialize, Clone)]
pub struct BatchEnrichProgress {
    pub current: usize,
    pub total: usize,
    pub track_title: String,
    pub status: String,
}

/// Result type wrapper for get_enrichment_suggestions.
#[derive(serde::Serialize)]
pub struct EnrichmentSuggestionResult {
    pub suggestions: Vec<enrichment::EnrichmentSuggestion>,
}

/// Apply enrichment to a single track: write to file tags + rb + serato.
/// Returns ApplyResult. Caller handles entitlement check.
pub fn apply_enrichment_inner(
    file_path: &str,
    fields: &HashMap<String, String>,
    targets: &enrichment::ApplyTargets,
    source_provider: &str,
) -> Result<enrichment::ApplyResult, String> {
    // Decode file:// URLs to filesystem paths (rekordbox stores paths as file://localhost/...)
    let decoded = super::utils::decode_file_url(file_path);
    let file_path = decoded.as_str();

    let mut result = enrichment::ApplyResult {
        file_tags_updated: false,
        rekordbox_updated: false,
        serato_updated: false,
        errors: vec![],
    };

    if fields.is_empty() {
        return Ok(result);
    }

    // 0. Capture current tag values for audit trail (before any writes)
    let old_values: HashMap<String, String> = {
        use lofty::prelude::*;
        let mut ov = HashMap::new();
        if let Ok(tagged) = lofty::read_from_path(file_path) {
            if let Some(tag) = tagged.primary_tag() {
                for field_name in fields.keys() {
                    let val: Option<String> = match field_name.as_str() {
                        "title" => tag.title().map(|s| s.to_string()),
                        "artist" => tag.artist().map(|s| s.to_string()),
                        "album" => tag.album().map(|s| s.to_string()),
                        "genre" => tag.genre().map(|s| s.to_string()),
                        "comment" => tag.comment().map(|s| s.to_string()),
                        "year" => tag.year().map(|y| y.to_string()),
                        "bpm" => tag.get_string(&lofty::tag::ItemKey::Bpm).map(|s| s.to_string()),
                        "key" => tag.get_string(&lofty::tag::ItemKey::InitialKey).map(|s| s.to_string()),
                        "label" => tag.get_string(&lofty::tag::ItemKey::Label).map(|s| s.to_string()),
                        "remixer" => tag.get_string(&lofty::tag::ItemKey::Remixer).map(|s| s.to_string()),
                        _ => None,
                    };
                    ov.insert(field_name.clone(), val.unwrap_or_default());
                }
            }
        }
        ov
    };

    // 1. Write to file tags via lofty
    if targets.file_tags {
        let batch = crate::BatchTagEdit {
            file_paths: vec![file_path.to_string()],
            title: fields.get("title").cloned(),
            artist: fields.get("artist").cloned(),
            album: fields.get("album").cloned(),
            genre: fields.get("genre").cloned(),
            year: fields.get("year").cloned(),
            bpm: fields.get("bpm").cloned(),
            key: fields.get("key").cloned(),
            comment: fields.get("comment").cloned(),
            label: fields.get("label").cloned(),
            remixer: fields.get("remixer").cloned(),
            rating: None,
        };
        match crate::batch_write_tags_inner(batch) {
            Ok(r) => {
                result.file_tags_updated = r.succeeded > 0;
                result.errors.extend(r.errors);
            }
            Err(e) => result.errors.push(format!("File tags: {}", e)),
        }
    }

    // 2. Publish to rekordbox DB
    if targets.rekordbox_db {
        let home = std::env::var("HOME").unwrap_or_default();
        let master_db = format!("{}/master.db", rb_dir(&home));
        if std::path::Path::new(&master_db).exists() {
            // Abort RB write if backup fails — never mutate without a safety net
            match crate::core::backup::backup_rekordbox(&home) {
                Ok(_) => {},
                Err(e) => {
                    result.errors.push(format!("RB backup failed — skipping RB write: {}", e));
                    // Skip entire RB write block; file tags (if written) remain,
                    // RB stays at old values. User sees the error, can retry.
                    return Ok(result);
                }
            }
            match crate::open_rb_master_db_readwrite(&master_db) {
                Ok(conn) => {
                    // Wrap all RB mutations in a transaction
                    if let Err(e) = conn.execute("BEGIN", []) {
                        result.errors.push(format!("RB BEGIN: {}", e));
                        return Ok(result);
                    }

                    let mut rb_failed = false;

                    // FK lookup inserts — surface errors instead of swallowing
                    for (field_name, table, name_col) in &[
                        ("artist", "djmdArtist", "Name"),
                        ("album", "djmdAlbum", "Name"),
                        ("genre", "djmdGenre", "Name"),
                        ("key", "djmdKey", "ScaleName"),
                        ("label", "djmdLabel", "Name"),
                        ("remixer", "djmdArtist", "Name"),
                    ] {
                        if let Some(v) = fields.get(*field_name) {
                            if !v.is_empty() {
                                if let Err(e) = crate::ensure_rb_lookup_param(&conn, table, name_col, v) {
                                    result.errors.push(format!("RB FK {}.{}: {}", table, name_col, e));
                                    rb_failed = true;
                                }
                            }
                        }
                    }

                    if !rb_failed {
                        let mut set_parts: Vec<String> = Vec::new();
                        let mut params: Vec<Box<dyn rusqlite::types::ToSql>> = Vec::new();
                        let mut idx = 1usize;

                        if let Some(v) = fields.get("title") {
                            set_parts.push(format!("Title = ?{}", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                        if let Some(v) = fields.get("bpm") {
                            let bpm_val: f64 = v.parse::<f64>().unwrap_or(0.0) * 100.0;
                            set_parts.push(format!("BPM = ?{}", idx));
                            params.push(Box::new(bpm_val)); idx += 1;
                        }
                        if let Some(v) = fields.get("comment") {
                            set_parts.push(format!("Commnt = ?{}", idx));
                            params.push(Box::new(v.clone())); idx += 1;
                        }
                        if let Some(v) = fields.get("year") {
                            let yr: i64 = v.parse::<i64>().unwrap_or(0);
                            set_parts.push(format!("ReleaseYear = ?{}", idx));
                            params.push(Box::new(yr)); idx += 1;
                        }

                        // FK fields
                        for (field_name, col, table, name_col) in &[
                            ("artist", "ArtistID", "djmdArtist", "Name"),
                            ("album", "AlbumID", "djmdAlbum", "Name"),
                            ("genre", "GenreID", "djmdGenre", "Name"),
                            ("key", "KeyID", "djmdKey", "ScaleName"),
                            ("label", "LabelID", "djmdLabel", "Name"),
                            ("remixer", "RemixerID", "djmdArtist", "Name"),
                        ] {
                            if let Some(v) = fields.get(*field_name) {
                                if v.is_empty() {
                                    set_parts.push(format!("{} = ''", col));
                                } else {
                                    set_parts.push(format!("{} = COALESCE((SELECT ID FROM {} WHERE {} = ?{} LIMIT 1), {})", col, table, name_col, idx, col));
                                    params.push(Box::new(v.clone())); idx += 1;
                                }
                            }
                        }

                        if !set_parts.is_empty() {
                            set_parts.push(format!("updated_at = ?{}", idx));
                            params.push(Box::new(crate::rb_datetime_now())); idx += 1;

                            let sql = format!(
                                "UPDATE djmdContent SET {} WHERE FolderPath = ?{} COLLATE NOCASE",
                                set_parts.join(", "), idx
                            );
                            params.push(Box::new(file_path.to_string()));
                            let param_refs: Vec<&dyn rusqlite::types::ToSql> = params.iter().map(|p| p.as_ref()).collect();
                            match conn.execute(&sql, param_refs.as_slice()) {
                                Ok(_) => result.rekordbox_updated = true,
                                Err(e) => {
                                    result.errors.push(format!("Rekordbox UPDATE: {}", e));
                                    rb_failed = true;
                                }
                            }
                        }
                    }

                    // Commit or rollback the entire RB write as one unit
                    if rb_failed {
                        let _ = conn.execute("ROLLBACK", []);
                        result.rekordbox_updated = false;
                    } else {
                        if let Err(e) = conn.execute("COMMIT", []) {
                            result.errors.push(format!("RB COMMIT: {}", e));
                            let _ = conn.execute("ROLLBACK", []);
                            result.rekordbox_updated = false;
                        }
                    }
                }
                Err(e) => result.errors.push(format!("Rekordbox open: {}", e)),
            }
        }
    }

    // 3. Serato
    if targets.serato_db {
        if targets.file_tags && result.file_tags_updated {
            result.serato_updated = true;
        } else {
            result.errors.push("Serato update requires file tags to be written first".into());
        }
    }

    // 4. Audit trail
    for (field, new_value) in fields {
        let old_val = old_values.get(field).map(|s| s.as_str()).unwrap_or("");
        enrichment::log_applied_enrichment(file_path, field, old_val, new_value, source_provider);
    }

    // 5. Clear suggestions
    enrichment::clear_suggestions(file_path);

    // 6. Clear caches
    crate::clear_rb_cache();
    crate::clear_health_track_cache();

    Ok(result)
}
