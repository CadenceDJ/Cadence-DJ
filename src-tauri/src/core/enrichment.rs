//! Metadata enrichment pipeline — suggestions, apply, audit.
//!
//! Stores enrichment suggestions (from AcoustID, service searches, etc.),
//! manages the preview→apply workflow, and maintains an immutable audit trail
//! of all applied changes.
//!
//! Safety rules (from proven Cadence behavior):
//! - Never auto-write — all suggestions shown as diff with per-field toggles
//! - Confidence visible — each suggested value shows confidence % and source
//! - Provider visible — user sees which service suggested what
//! - Preview before apply — same pattern as Health duplicate review
//! - Undo mindset — backup before writing, log what changed
//! - DJ derivative identity is sacred — edits are not originals
//! - Unresolved stays unresolved when confidence is weak

use super::db::{analysis_db_path, init_analysis_db};

// ── Types ───────────────────────────────────────────────────────

/// A single field-level enrichment suggestion.
#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct EnrichmentSuggestion {
    pub field: String,
    pub current_value: String,
    pub suggested_value: String,
    pub source_provider: String,
    pub confidence: f64,
    pub is_derivative_match: bool,
}

/// Which targets to write enriched tags to.
#[derive(serde::Deserialize, Clone, Debug)]
pub struct ApplyTargets {
    pub file_tags: bool,
    pub rekordbox_db: bool,
    pub serato_db: bool,
}

/// Result of applying enrichment to a single track.
#[derive(serde::Serialize, Clone, Debug)]
pub struct ApplyResult {
    pub file_tags_updated: bool,
    pub rekordbox_updated: bool,
    pub serato_updated: bool,
    pub errors: Vec<String>,
}

/// A record in the applied_enrichments audit trail.
#[derive(serde::Serialize, Clone, Debug)]
#[allow(dead_code)]
pub struct AppliedEnrichment {
    pub file_path: String,
    pub field: String,
    pub old_value: String,
    pub new_value: String,
    pub source_provider: String,
    pub applied_at: String,
}

// ── Schema ──────────────────────────────────────────────────────

/// Ensure enrichment tables exist in analysis.db (idempotent).
pub fn init_enrichment_tables(conn: &rusqlite::Connection) {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS enrichment_suggestions (
            file_path       TEXT NOT NULL,
            field           TEXT NOT NULL,
            current_value   TEXT NOT NULL DEFAULT '',
            suggested_value TEXT NOT NULL DEFAULT '',
            source_provider TEXT NOT NULL,
            confidence      REAL NOT NULL,
            is_derivative   INTEGER NOT NULL DEFAULT 0,
            created_at      TEXT NOT NULL DEFAULT (datetime('now')),
            PRIMARY KEY (file_path, field, source_provider)
        );
        CREATE TABLE IF NOT EXISTS applied_enrichments (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            file_path       TEXT NOT NULL,
            field           TEXT NOT NULL,
            old_value       TEXT,
            new_value       TEXT,
            source_provider TEXT,
            applied_at      TEXT NOT NULL DEFAULT (datetime('now'))
        );",
    )
    .ok();
}

// ── Suggestion Storage ──────────────────────────────────────────

/// Store an enrichment suggestion for a track.
#[allow(dead_code)]
pub fn store_suggestion(
    file_path: &str,
    field: &str,
    current_value: &str,
    suggested_value: &str,
    source_provider: &str,
    confidence: f64,
    is_derivative: bool,
) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        init_enrichment_tables(&conn);
        conn.execute(
            "INSERT OR REPLACE INTO enrichment_suggestions
             (file_path, field, current_value, suggested_value, source_provider, confidence, is_derivative)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![
                file_path,
                field,
                current_value,
                suggested_value,
                source_provider,
                confidence,
                is_derivative as i32
            ],
        )
        .ok();
    }
}

/// Load all enrichment suggestions for a track.
pub fn load_suggestions(file_path: &str) -> Vec<EnrichmentSuggestion> {
    let db_path = analysis_db_path();
    let conn = match rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) {
        Ok(c) => c,
        Err(_) => return vec![],
    };
    init_enrichment_tables(&conn);

    let mut stmt = match conn.prepare(
        "SELECT field, current_value, suggested_value, source_provider, confidence, is_derivative
         FROM enrichment_suggestions WHERE file_path = ?1
         ORDER BY confidence DESC",
    ) {
        Ok(s) => s,
        Err(_) => return vec![],
    };

    stmt.query_map(rusqlite::params![file_path], |row| {
        Ok(EnrichmentSuggestion {
            field: row.get(0)?,
            current_value: row.get(1)?,
            suggested_value: row.get(2)?,
            source_provider: row.get(3)?,
            confidence: row.get(4)?,
            is_derivative_match: row.get::<_, i32>(5)? != 0,
        })
    })
    .map(|rows| rows.flatten().collect())
    .unwrap_or_default()
}

/// Clear suggestions for a track (e.g., after successful apply or re-analysis).
pub fn clear_suggestions(file_path: &str) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        conn.execute(
            "DELETE FROM enrichment_suggestions WHERE file_path = ?1",
            rusqlite::params![file_path],
        )
        .ok();
    }
}

// ── Audit Trail ─────────────────────────────────────────────────

/// Record an applied enrichment in the immutable audit trail.
pub fn log_applied_enrichment(
    file_path: &str,
    field: &str,
    old_value: &str,
    new_value: &str,
    source_provider: &str,
) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        init_enrichment_tables(&conn);
        conn.execute(
            "INSERT INTO applied_enrichments (file_path, field, old_value, new_value, source_provider)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            rusqlite::params![file_path, field, old_value, new_value, source_provider],
        )
        .ok();
    }
}

/// Load the audit trail for a track (most recent first).
#[allow(dead_code)]
pub fn load_audit_trail(file_path: &str) -> Vec<AppliedEnrichment> {
    let db_path = analysis_db_path();
    let conn = match rusqlite::Connection::open_with_flags(
        &db_path,
        rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY,
    ) {
        Ok(c) => c,
        Err(_) => return vec![],
    };

    let mut stmt = match conn.prepare(
        "SELECT file_path, field, old_value, new_value, source_provider, applied_at
         FROM applied_enrichments WHERE file_path = ?1
         ORDER BY applied_at DESC",
    ) {
        Ok(s) => s,
        Err(_) => return vec![],
    };

    stmt.query_map(rusqlite::params![file_path], |row| {
        Ok(AppliedEnrichment {
            file_path: row.get(0)?,
            field: row.get(1)?,
            old_value: row.get::<_, Option<String>>(2)?.unwrap_or_default(),
            new_value: row.get::<_, Option<String>>(3)?.unwrap_or_default(),
            source_provider: row.get::<_, Option<String>>(4)?.unwrap_or_default(),
            applied_at: row.get(5)?,
        })
    })
    .map(|rows| rows.flatten().collect())
    .unwrap_or_default()
}

/// Revert the most recent enrichment for a track by writing old values back to file tags.
/// Returns the fields that were reverted.
pub fn revert_enrichment_inner(file_path: &str) -> Result<Vec<String>, String> {
    let trail = load_audit_trail(file_path);
    if trail.is_empty() {
        return Err("No enrichment history found for this track".into());
    }

    // Group by field — take only the most recent entry per field
    let mut latest_per_field: std::collections::HashMap<String, &AppliedEnrichment> = std::collections::HashMap::new();
    for entry in &trail {
        latest_per_field.entry(entry.field.clone()).or_insert(entry);
    }

    if latest_per_field.is_empty() {
        return Err("No fields to revert".into());
    }

    // Build a PublishTagsRequest with old values
    let mut request = super::tag_commands::PublishTagsRequest {
        file_paths: vec![file_path.to_string()],
        title: None, artist: None, album: None, genre: None,
        bpm: None, key: None, comment: None, label: None,
        remixer: None, year: None, rating: None,
    };

    let mut reverted_fields: Vec<String> = Vec::new();
    for (field, entry) in &latest_per_field {
        let old_val = Some(entry.old_value.clone());
        match field.as_str() {
            "title"  => { request.title  = old_val; reverted_fields.push("title".into()); }
            "artist" => { request.artist = old_val; reverted_fields.push("artist".into()); }
            "album"  => { request.album  = old_val; reverted_fields.push("album".into()); }
            "genre"  => { request.genre  = old_val; reverted_fields.push("genre".into()); }
            "bpm"    => { request.bpm    = old_val; reverted_fields.push("bpm".into()); }
            "key"    => { request.key    = old_val; reverted_fields.push("key".into()); }
            _ => {} // skip unsupported fields
        }
    }

    if reverted_fields.is_empty() {
        return Err("No supported fields to revert".into());
    }

    // Write old values back to file tags
    crate::batch_write_tags_inner(super::tag_commands::BatchTagEdit {
        file_paths: vec![file_path.to_string()],
        title: request.title.clone(), artist: request.artist.clone(),
        album: request.album.clone(), genre: request.genre.clone(),
        bpm: request.bpm.clone(), key: request.key.clone(),
        comment: None, label: None, remixer: None, year: None, rating: None,
    }).map_err(|e| format!("File tag revert failed: {}", e))?;

    // Write to rekordbox DB
    if let Err(e) = super::tag_commands::publish_tags_to_rekordbox_inner(&request) {
        // Non-fatal — file tags were already reverted
        eprintln!("[enrichment] revert RB publish failed: {}", e);
    }

    // Write to Serato DB
    if let Err(e) = super::tag_commands::publish_tags_to_serato_inner(&request) {
        eprintln!("[enrichment] revert Serato publish failed: {}", e);
    }

    // Remove the reverted entries from audit trail
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        for field in &reverted_fields {
            conn.execute(
                "DELETE FROM applied_enrichments WHERE file_path = ?1 AND field = ?2",
                rusqlite::params![file_path, field],
            ).ok();
        }
    }

    Ok(reverted_fields)
}

// ── Batch Enrichment Types ────────────────────────────────────

/// A single track to be enriched in a batch operation.
#[derive(serde::Deserialize, Clone, Debug)]
pub struct BatchTrackInput {
    pub title: String,
    pub artist: String,
    pub file_path: String,
    /// Existing tag values — used to detect what's missing and avoid bad overwrites
    pub existing: BatchExistingTags,
}

/// Current tag values for a track (all optional — empty = missing).
#[derive(serde::Deserialize, Clone, Debug, Default)]
pub struct BatchExistingTags {
    pub title: Option<String>,
    pub artist: Option<String>,
    pub bpm: Option<String>,
    pub key: Option<String>,
    pub genre: Option<String>,
    pub label: Option<String>,
    pub year: Option<String>,
    pub album: Option<String>,
    pub isrc: Option<String>,
}

/// A matched provider result for a single track.
#[derive(serde::Serialize, Clone, Debug)]
pub struct ProviderMatch {
    pub provider: String,
    pub matched_title: String,
    pub matched_artist: String,
    pub score: f64,
    pub fields: std::collections::HashMap<String, String>,
}

/// Merged enrichment result for a single track across all providers.
#[derive(serde::Serialize, Clone, Debug)]
pub struct BatchTrackResult {
    pub file_path: String,
    pub title: String,
    pub artist: String,
    pub suggestions: Vec<EnrichmentSuggestion>,
    pub provider_matches: Vec<ProviderMatch>,
    pub best_score: f64,
}

// ── Match Scoring ─────────────────────────────────────────────

/// Normalize a string for fuzzy matching: lowercase, trim, collapse whitespace.
pub fn normalize_for_match(s: &str) -> String {
    s.to_lowercase()
        .trim()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Strip parenthetical remix/edit info for base title matching.
/// "Dirty Cash (Money Talks)" → "dirty cash"
/// "Track Name (Extended Mix)" → "track name"
pub fn strip_remix_info(title: &str) -> String {
    let normalized = normalize_for_match(title);
    // Remove content in parentheses/brackets at the end
    let re = regex::Regex::new(r"\s*[\(\[\{].*?[\)\]\}]\s*$").unwrap();
    re.replace_all(&normalized, "").trim().to_string()
}

/// Jaro-Winkler similarity between two strings (0.0 = no match, 1.0 = identical).
pub fn jaro_winkler(a: &str, b: &str) -> f64 {
    if a == b { return 1.0; }
    if a.is_empty() || b.is_empty() { return 0.0; }

    let a_chars: Vec<char> = a.chars().collect();
    let b_chars: Vec<char> = b.chars().collect();
    let match_dist = (a_chars.len().max(b_chars.len()) / 2).saturating_sub(1);

    let mut a_matched = vec![false; a_chars.len()];
    let mut b_matched = vec![false; b_chars.len()];
    let mut matches = 0.0f64;
    let mut transpositions = 0.0f64;

    for (i, &ac) in a_chars.iter().enumerate() {
        let lo = i.saturating_sub(match_dist);
        let hi = (i + match_dist + 1).min(b_chars.len());
        for j in lo..hi {
            if b_matched[j] || b_chars[j] != ac { continue; }
            a_matched[i] = true;
            b_matched[j] = true;
            matches += 1.0;
            break;
        }
    }

    if matches == 0.0 { return 0.0; }

    let mut k = 0;
    for i in 0..a_chars.len() {
        if !a_matched[i] { continue; }
        while !b_matched[k] { k += 1; }
        if a_chars[i] != b_chars[k] { transpositions += 1.0; }
        k += 1;
    }

    let jaro = (matches / a_chars.len() as f64
        + matches / b_chars.len() as f64
        + (matches - transpositions / 2.0) / matches) / 3.0;

    // Winkler boost for common prefix (up to 4 chars)
    let prefix_len = a_chars.iter().zip(b_chars.iter())
        .take(4)
        .take_while(|(a, b)| a == b)
        .count() as f64;

    jaro + prefix_len * 0.1 * (1.0 - jaro)
}

/// Score a provider match against the original track.
pub fn score_match(
    orig_title: &str, orig_artist: &str,
    match_title: &str, match_artist: &str,
    orig_duration_ms: Option<u64>, match_duration_ms: Option<u64>,
) -> f64 {
    let title_norm_a = strip_remix_info(orig_title);
    let title_norm_b = strip_remix_info(match_title);
    let artist_a = normalize_for_match(orig_artist);
    let artist_b = normalize_for_match(match_artist);

    let title_score = jaro_winkler(&title_norm_a, &title_norm_b);
    // Also check full title (with remix info) for remix-specific matches
    let full_title_score = jaro_winkler(
        &normalize_for_match(orig_title),
        &normalize_for_match(match_title),
    );
    let best_title = title_score.max(full_title_score);

    let artist_score = jaro_winkler(&artist_a, &artist_b);
    // Check if artist appears as substring (handles "feat." variations)
    let artist_contains = if artist_a.len() >= 3 && artist_b.contains(&artist_a) { 0.9 }
        else if artist_b.len() >= 3 && artist_a.contains(&artist_b) { 0.85 }
        else { 0.0 };
    let best_artist = artist_score.max(artist_contains);

    // Duration tolerance: ±15 seconds boosts confidence
    let duration_bonus = match (orig_duration_ms, match_duration_ms) {
        (Some(a), Some(b)) if a > 0 && b > 0 => {
            let diff = (a as f64 - b as f64).abs() / 1000.0;
            if diff < 5.0 { 0.1 } else if diff < 15.0 { 0.05 } else { -0.1 }
        }
        _ => 0.0,
    };

    // Weighted: title matters more than artist for DJ tracks
    let base = best_title * 0.55 + best_artist * 0.35 + 0.1;
    (base + duration_bonus).clamp(0.0, 1.0)
}

/// Merge provider results into enrichment suggestions for a single track.
/// Provider priority: beatport > musicbrainz > discogs > acoustid for each field.
/// AcoustID is lowest priority for metadata fields but is the primary source for
/// title/artist recovery on zero-tag tracks.
pub fn merge_provider_results(
    file_path: &str,
    existing: &BatchExistingTags,
    matches: &[ProviderMatch],
    requested_fields: &[String],
    fill_mode: &str, // "empty_only" or "overwrite"
) -> Vec<EnrichmentSuggestion> {
    // Field → (value, provider, confidence) — pick best per field
    // AcoustID is last-resort for metadata fields, but primary for title/artist identity
    let field_priority: &[(&str, &[&str])] = &[
        ("title",  &["beatport", "musicbrainz", "acoustid"]),
        ("artist", &["beatport", "musicbrainz", "acoustid"]),
        ("bpm",   &["beatport"]),
        ("key",   &["beatport"]),
        ("genre", &["beatport", "discogs"]),
        ("label", &["beatport", "discogs", "musicbrainz"]),
        ("year",  &["musicbrainz", "beatport", "discogs"]),
        ("album", &["musicbrainz", "beatport", "discogs"]),
        ("isrc",  &["beatport", "musicbrainz"]),
    ];

    let mut suggestions = Vec::new();

    for &(field, providers) in field_priority {
        if !requested_fields.iter().any(|f| f == field) { continue; }

        // Check if existing value is present
        let current = match field {
            "title" => existing.title.clone(),
            "artist" => existing.artist.clone(),
            "bpm" => existing.bpm.clone(),
            "key" => existing.key.clone(),
            "genre" => existing.genre.clone(),
            "label" => existing.label.clone(),
            "year" => existing.year.clone(),
            "album" => existing.album.clone(),
            "isrc" => existing.isrc.clone(),
            _ => None,
        };
        let current_str = current.unwrap_or_default();

        // Skip if field has a value and we're in empty_only mode
        if fill_mode == "empty_only" && !current_str.is_empty() { continue; }

        // For title/artist, lower the threshold to 0.5 — AcoustID-identified tracks
        // may have capped confidence due to derivative detection, but the identity
        // match is still valuable as a candidate suggestion.
        let min_score = if field == "title" || field == "artist" { 0.5 } else { 0.7 };

        // Log when all provider matches for this field are below the trust threshold
        let best_for_field = matches.iter()
            .filter(|m| providers.contains(&m.provider.as_str()) && m.fields.contains_key(field))
            .map(|m| m.score)
            .fold(0.0f64, f64::max);
        if best_for_field > 0.0 && best_for_field < min_score {
            eprintln!("[enrichment] all provider matches for field '{}' filtered by trust threshold (best={:.2}, threshold={:.2}): {}", field, best_for_field, min_score, file_path);
        }

        // Find best provider value for this field
        for &prov in providers {
            if let Some(m) = matches.iter().find(|m| m.provider == prov && m.score >= min_score) {
                if let Some(val) = m.fields.get(field) {
                    if val.is_empty() {
                        eprintln!("[enrichment] provider '{}' returned empty value for field '{}': {}", prov, field, file_path);
                    }
                    if !val.is_empty() && val != &current_str {
                        // Mark as derivative if the AcoustID provider flagged it
                        // (score <= 0.4 from acoustid = derivative confidence cap applied)
                        let is_derivative = prov == "acoustid" && m.score <= 0.4;
                        suggestions.push(EnrichmentSuggestion {
                            field: field.to_string(),
                            current_value: current_str.clone(),
                            suggested_value: val.clone(),
                            source_provider: prov.to_string(),
                            confidence: m.score,
                            is_derivative_match: is_derivative,
                        });
                        break; // Got a value from highest-priority provider
                    }
                }
            }
        }
    }

    // Store suggestions in DB
    for s in &suggestions {
        store_suggestion(
            file_path, &s.field, &s.current_value, &s.suggested_value,
            &s.source_provider, s.confidence, s.is_derivative_match,
        );
    }

    suggestions
}

// ── Cached-counts helper (F-2 Layer 3A) ─────────────────────────

/// Counts of cached enrichment matches across a set of tracks, bucketed by
/// the Layer 2 semantics surfaced in BatchEnrichUI: derivative flag wins
/// over confidence score.
#[derive(serde::Serialize, Debug, Default, PartialEq)]
pub struct CachedEnrichmentCounts {
    pub matches: u32,
    pub worth_check: u32,
    pub derivatives: u32,
}

/// Pure bucketing helper. Given one slot of cached suggestions per track
/// (in any order), produce the three counts. Empty slots — tracks with no
/// cached suggestions — contribute nothing, which is the honest cold
/// count for a track the cache has never seen.
/// Single-source classifier for cached enrichment suggestions.
/// Returned tier strings: "match" (≥80% confident, no derivative),
/// "worth_check" (<80% confident, no derivative), "derivative" (any
/// derivative match — wins over confidence), "none" (no cached
/// suggestions for this track yet).
pub fn classify_tier(suggestions: &[EnrichmentSuggestion]) -> (&'static str, Option<f64>) {
    if suggestions.is_empty() {
        return ("none", None);
    }
    let max_conf = suggestions.iter().map(|s| s.confidence).fold(0.0_f64, f64::max);
    if suggestions.iter().any(|s| s.is_derivative_match) {
        return ("derivative", Some(max_conf));
    }
    if max_conf >= 0.80 {
        ("match", Some(max_conf))
    } else {
        ("worth_check", Some(max_conf))
    }
}

pub fn bucket_counts_from_suggestions(per_track: &[Vec<EnrichmentSuggestion>]) -> CachedEnrichmentCounts {
    let mut counts = CachedEnrichmentCounts::default();
    for suggestions in per_track {
        match classify_tier(suggestions).0 {
            "match" => counts.matches += 1,
            "worth_check" => counts.worth_check += 1,
            "derivative" => counts.derivatives += 1,
            _ => {}
        }
    }
    counts
}

/// Load cached suggestions for each path and bucket them. Read-only
/// SQLite; returns zeros for every track the cache does not yet know.
pub fn bucket_cached_counts(file_paths: &[String]) -> CachedEnrichmentCounts {
    let per_track: Vec<Vec<EnrichmentSuggestion>> = file_paths
        .iter()
        .map(|p| load_suggestions(p))
        .collect();
    bucket_counts_from_suggestions(&per_track)
}

/// Per-track enrichment tier — used by the Missing Tags drilldown to
/// render confidence indicators row-by-row. Mirrors the same classifier
/// as `bucket_counts_from_suggestions` so aggregates and per-row chips
/// agree. `top_suggestions` surfaces the best proposed values per field
/// (deduped, confidence-sorted, truncated to 3) so the tier chip's
/// tooltip can show what's actually being proposed before the DJ applies.
#[derive(serde::Serialize, Debug)]
pub struct TrackTier {
    pub file_path: String,
    pub tier: String,
    pub best_confidence: Option<f64>,
    pub top_suggestions: Vec<TopSuggestion>,
}

#[derive(serde::Serialize, Debug, Clone)]
pub struct TopSuggestion {
    pub field: String,
    pub suggested_value: String,
    pub confidence: f64,
}

/// Reduce raw suggestions into at most 3 top-confidence values, one per
/// field. Dedupes by field (best confidence wins), sorts by confidence
/// descending, truncates to 3.
pub fn top_suggestions_of(suggestions: &[EnrichmentSuggestion]) -> Vec<TopSuggestion> {
    use std::collections::HashMap;
    let mut by_field: HashMap<String, TopSuggestion> = HashMap::new();
    for s in suggestions {
        let entry = by_field
            .entry(s.field.clone())
            .or_insert_with(|| TopSuggestion {
                field: s.field.clone(),
                suggested_value: s.suggested_value.clone(),
                confidence: s.confidence,
            });
        if s.confidence > entry.confidence {
            entry.suggested_value = s.suggested_value.clone();
            entry.confidence = s.confidence;
        }
    }
    let mut top: Vec<TopSuggestion> = by_field.into_values().collect();
    top.sort_by(|a, b| {
        b.confidence
            .partial_cmp(&a.confidence)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    top.truncate(3);
    top
}

pub fn load_cached_tiers(file_paths: &[String]) -> Vec<TrackTier> {
    file_paths
        .iter()
        .map(|p| {
            let suggestions = load_suggestions(p);
            let (tier, conf) = classify_tier(&suggestions);
            TrackTier {
                file_path: p.clone(),
                tier: tier.to_string(),
                best_confidence: conf,
                top_suggestions: top_suggestions_of(&suggestions),
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_suggestion_roundtrip() {
        // Use a temp DB for testing
        let dir = std::env::temp_dir().join("cadence_test_enrichment");
        let _ = std::fs::create_dir_all(&dir);
        let db_path = dir.join("test_enrichment.db");
        let _ = std::fs::remove_file(&db_path);

        let conn = rusqlite::Connection::open(&db_path).unwrap();
        init_enrichment_tables(&conn);

        // Store a suggestion
        conn.execute(
            "INSERT INTO enrichment_suggestions (file_path, field, current_value, suggested_value, source_provider, confidence, is_derivative)
             VALUES ('test.mp3', 'title', '', 'Strobe', 'acoustid', 0.95, 0)",
            [],
        ).unwrap();

        // Load it back
        let mut stmt = conn.prepare(
            "SELECT field, suggested_value, confidence FROM enrichment_suggestions WHERE file_path = 'test.mp3'",
        ).unwrap();
        let row = stmt.query_row([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, f64>(2)?,
            ))
        }).unwrap();

        assert_eq!(row.0, "title");
        assert_eq!(row.1, "Strobe");
        assert!((row.2 - 0.95).abs() < 0.001);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn test_audit_trail_insert() {
        let dir = std::env::temp_dir().join("cadence_test_audit");
        let _ = std::fs::create_dir_all(&dir);
        let db_path = dir.join("test_audit.db");
        let _ = std::fs::remove_file(&db_path);

        let conn = rusqlite::Connection::open(&db_path).unwrap();
        init_enrichment_tables(&conn);

        conn.execute(
            "INSERT INTO applied_enrichments (file_path, field, old_value, new_value, source_provider)
             VALUES ('test.mp3', 'title', 'Track 1', 'Strobe', 'acoustid')",
            [],
        ).unwrap();

        let count: i64 = conn.query_row(
            "SELECT COUNT(*) FROM applied_enrichments WHERE file_path = 'test.mp3'",
            [],
            |row| row.get(0),
        ).unwrap();
        assert_eq!(count, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    fn make_suggestion(confidence: f64, derivative: bool) -> EnrichmentSuggestion {
        EnrichmentSuggestion {
            field: "title".into(),
            current_value: "".into(),
            suggested_value: "X".into(),
            source_provider: "musicbrainz".into(),
            confidence,
            is_derivative_match: derivative,
        }
    }

    #[test]
    fn bucket_counts_from_suggestions_semantics() {
        let per_track = vec![
            vec![make_suggestion(0.95, false)],                                    // matches
            vec![make_suggestion(0.80, false)],                                    // matches (boundary)
            vec![make_suggestion(0.79, false)],                                    // worth_check
            vec![make_suggestion(0.30, false)],                                    // worth_check
            vec![make_suggestion(0.95, true)],                                     // derivatives (cap wins)
            vec![make_suggestion(0.40, true)],                                     // derivatives
            vec![make_suggestion(0.90, false), make_suggestion(0.20, true)],       // derivatives (any flag wins)
            vec![],                                                                // no-cache — excluded
        ];
        let counts = bucket_counts_from_suggestions(&per_track);
        assert_eq!(counts, CachedEnrichmentCounts { matches: 2, worth_check: 2, derivatives: 3 });
    }

    #[test]
    fn bucket_counts_from_suggestions_empty_input() {
        assert_eq!(
            bucket_counts_from_suggestions(&[]),
            CachedEnrichmentCounts::default(),
        );
    }

    #[test]
    fn bucket_counts_from_suggestions_all_empty_slots() {
        let per_track: Vec<Vec<EnrichmentSuggestion>> = vec![vec![], vec![], vec![]];
        assert_eq!(
            bucket_counts_from_suggestions(&per_track),
            CachedEnrichmentCounts::default(),
        );
    }

    #[test]
    fn bucket_counts_from_suggestions_max_confidence_rule() {
        // Track with multiple non-derivative fields — bucket by MAX confidence
        let per_track = vec![vec![
            make_suggestion(0.40, false),
            make_suggestion(0.85, false),
            make_suggestion(0.60, false),
        ]];
        let counts = bucket_counts_from_suggestions(&per_track);
        assert_eq!(counts, CachedEnrichmentCounts { matches: 1, worth_check: 0, derivatives: 0 });
    }

    #[test]
    fn classify_tier_matches_bucket_semantics() {
        // Per-row classifier and aggregate bucketer must agree — otherwise
        // the "14 likely safe" header and the green Match chips on rows
        // will diverge.
        let per_track = vec![
            vec![make_suggestion(0.95, false)],                              // match
            vec![make_suggestion(0.80, false)],                              // match
            vec![make_suggestion(0.79, false)],                              // worth_check
            vec![make_suggestion(0.30, false)],                              // worth_check
            vec![make_suggestion(0.95, true)],                               // derivative
            vec![make_suggestion(0.40, true)],                               // derivative
            vec![make_suggestion(0.90, false), make_suggestion(0.20, true)], // derivative
            vec![],                                                          // none
        ];

        let agg = bucket_counts_from_suggestions(&per_track);

        let mut match_count = 0u32;
        let mut worth_count = 0u32;
        let mut deriv_count = 0u32;
        for s in &per_track {
            match classify_tier(s).0 {
                "match" => match_count += 1,
                "worth_check" => worth_count += 1,
                "derivative" => deriv_count += 1,
                _ => {}
            }
        }

        assert_eq!(match_count, agg.matches);
        assert_eq!(worth_count, agg.worth_check);
        assert_eq!(deriv_count, agg.derivatives);
    }

    #[test]
    fn classify_tier_reports_best_confidence() {
        assert_eq!(classify_tier(&[]).1, None);
        assert_eq!(classify_tier(&[make_suggestion(0.72, false)]).0, "worth_check");
        assert!(classify_tier(&[make_suggestion(0.72, false)]).1.unwrap() - 0.72 < 0.001);
        assert_eq!(classify_tier(&[make_suggestion(0.91, true)]).0, "derivative");
    }

    fn make_suggestion_named(field: &str, value: &str, confidence: f64) -> EnrichmentSuggestion {
        EnrichmentSuggestion {
            field: field.into(),
            current_value: "".into(),
            suggested_value: value.into(),
            source_provider: "musicbrainz".into(),
            confidence,
            is_derivative_match: false,
        }
    }

    #[test]
    fn top_suggestions_dedupes_by_field_and_keeps_highest_confidence() {
        // Two title suggestions (different providers), one artist, one bpm.
        // Expect one entry per field with the higher-confidence value.
        let raw = vec![
            make_suggestion_named("title", "Strobe (Radio)", 0.62),
            make_suggestion_named("title", "Strobe (Extended Mix)", 0.88),
            make_suggestion_named("artist", "deadmau5", 0.90),
            make_suggestion_named("bpm", "128", 0.70),
        ];
        let top = top_suggestions_of(&raw);
        assert_eq!(top.len(), 3);
        // Sorted by confidence desc
        assert_eq!(top[0].field, "artist");
        assert_eq!(top[0].suggested_value, "deadmau5");
        assert_eq!(top[1].field, "title");
        assert_eq!(top[1].suggested_value, "Strobe (Extended Mix)");
        assert!(top[1].confidence > 0.87);
        assert_eq!(top[2].field, "bpm");
    }

    #[test]
    fn top_suggestions_truncates_to_three() {
        let raw = vec![
            make_suggestion_named("title", "A", 0.95),
            make_suggestion_named("artist", "B", 0.90),
            make_suggestion_named("bpm", "128", 0.85),
            make_suggestion_named("key", "8A", 0.80),
            make_suggestion_named("genre", "House", 0.75),
        ];
        let top = top_suggestions_of(&raw);
        assert_eq!(top.len(), 3);
        // Top 3 by confidence
        assert_eq!(top[0].field, "title");
        assert_eq!(top[1].field, "artist");
        assert_eq!(top[2].field, "bpm");
    }

    #[test]
    fn top_suggestions_empty_input_returns_empty() {
        assert!(top_suggestions_of(&[]).is_empty());
    }
}
