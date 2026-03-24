//! AcoustID lookup and DJ derivative detection.
//!
//! Pure functions for querying AcoustID, parsing results, caching,
//! and detecting DJ derivative versions. No Tauri dependency.

use super::db::{analysis_db_path, init_analysis_db};

// ── Types ───────────────────────────────────────────────────────

/// Result of an AcoustID lookup for a single track.
#[derive(Clone, Debug)]
pub struct AcoustIdMatch {
    pub mbid: Option<String>,
    pub matched_title: Option<String>,
    pub matched_artist: Option<String>,
    pub matched_duration_secs: Option<f64>,
    pub confidence: f64,
    pub is_derivative: bool,
    pub derivative_reason: String,
}

// ── Cache ───────────────────────────────────────────────────────

/// Check the durable cache for a previous AcoustID result.
pub fn load_cached_acoustid(chromaprint: &str) -> Option<AcoustIdMatch> {
    let db_path = analysis_db_path();
    let conn = rusqlite::Connection::open(&db_path).ok()?;
    init_analysis_db(&conn);
    let row = conn.query_row(
        "SELECT mbid, matched_title, matched_artist, matched_duration_secs, confidence
         FROM acoustid_results WHERE chromaprint = ?1",
        rusqlite::params![chromaprint],
        |row| {
            Ok((
                row.get::<_, Option<String>>(0)?,
                row.get::<_, Option<String>>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<f64>>(3)?,
                row.get::<_, f64>(4)?,
            ))
        },
    ).ok()?;
    let (mbid, title, artist, dur, confidence) = row;
    Some(AcoustIdMatch {
        mbid,
        matched_title: title,
        matched_artist: artist,
        matched_duration_secs: dur,
        confidence,
        is_derivative: false,
        derivative_reason: String::new(),
    })
}

/// Cache an AcoustID result durably (even if no match — prevents repeated API calls).
pub fn cache_acoustid_result(
    chromaprint: &str,
    mbid: &Option<String>,
    title: &Option<String>,
    artist: &Option<String>,
    duration: Option<f64>,
    confidence: f64,
    raw_json: &str,
) {
    let db_path = analysis_db_path();
    if let Ok(conn) = rusqlite::Connection::open(&db_path) {
        init_analysis_db(&conn);
        conn.execute(
            "INSERT OR REPLACE INTO acoustid_results (chromaprint, mbid, matched_title, matched_artist, matched_duration_secs, confidence, raw_json)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            rusqlite::params![chromaprint, mbid, title, artist, duration, confidence, raw_json],
        ).ok();
    }
}

// ── AcoustID API ────────────────────────────────────────────────

/// Resolve the AcoustID API key from env var or config file.
pub fn resolve_api_key() -> Option<String> {
    std::env::var("ACOUSTID_API_KEY")
        .ok()
        .or_else(|| {
            let home = std::env::var("HOME").ok()?;
            let config_path = format!(
                "{}/Library/Application Support/Cadence/acoustid_key.txt",
                home
            );
            std::fs::read_to_string(config_path)
                .ok()
                .map(|s| s.trim().to_string())
        })
        .filter(|k| !k.is_empty())
}

/// Parse the best match from an AcoustID API JSON response.
/// Returns (mbid, title, artist, duration, confidence).
pub fn parse_acoustid_response(
    body: &str,
) -> (Option<String>, Option<String>, Option<String>, Option<f64>, f64) {
    let json: serde_json::Value = match serde_json::from_str(body) {
        Ok(v) => v,
        Err(_) => return (None, None, None, None, 0.0),
    };

    let mut best_mbid: Option<String> = None;
    let mut best_title: Option<String> = None;
    let mut best_artist: Option<String> = None;
    let mut best_duration: Option<f64> = None;
    let mut best_confidence: f64 = 0.0;

    if let Some(results) = json.get("results").and_then(|r| r.as_array()) {
        for result in results {
            let score = result
                .get("score")
                .and_then(|s| s.as_f64())
                .unwrap_or(0.0);
            if score <= best_confidence {
                continue;
            }

            if let Some(recordings) = result.get("recordings").and_then(|r| r.as_array()) {
                if let Some(rec) = recordings.first() {
                    best_mbid = rec.get("id").and_then(|v| v.as_str()).map(String::from);
                    best_title = rec.get("title").and_then(|v| v.as_str()).map(String::from);
                    best_duration = rec.get("duration").and_then(|v| v.as_f64());
                    if let Some(artists) = rec.get("artists").and_then(|a| a.as_array()) {
                        if let Some(artist) = artists.first() {
                            best_artist = artist
                                .get("name")
                                .and_then(|v| v.as_str())
                                .map(String::from);
                        }
                    }
                    best_confidence = score;
                }
            }
        }
    }

    (best_mbid, best_title, best_artist, best_duration, best_confidence)
}

// ── Derivative Detection ────────────────────────────────────────

/// Check if a track appears to be a DJ derivative version.
///
/// Derivative = edit, remix, mashup, bootleg, VIP, intro/outro, extended,
/// club mix, radio edit, instrumental, acapella, re-drum, flip, dub, etc.
///
/// Signals checked:
/// 1. Duration mismatch: >15% or >30s difference from matched recording
/// 2. Version marker in filename
///
/// When derivative signals are detected, confidence should be capped at 0.4
/// and the result should be surfaced as a candidate reference, not rename truth.
pub fn check_derivative_signals(
    local_duration: f64,
    matched_duration: Option<f64>,
    file_path: &str,
) -> (bool, String) {
    let mut reasons: Vec<&str> = Vec::new();

    // Duration mismatch: >15% or >30s difference
    if let Some(match_dur) = matched_duration {
        if match_dur > 0.0 && local_duration > 0.0 {
            let diff = (local_duration - match_dur).abs();
            let pct = diff / match_dur;
            if diff > 30.0 || pct > 0.15 {
                reasons.push("duration mismatch");
            }
        }
    }

    // Check filename for version markers
    let filename = std::path::Path::new(file_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("")
        .to_lowercase();

    let markers = [
        "edit",
        "remix",
        "rework",
        "mashup",
        "bootleg",
        "vip",
        "intro",
        "outro",
        "extended",
        "club mix",
        "radio edit",
        "instrumental",
        "acapella",
        "a cappella",
        "re-drum",
        "redrum",
        "flip",
        "dub",
        "dub mix",
    ];

    for marker in &markers {
        if filename.contains(marker) {
            reasons.push("version marker in filename");
            break;
        }
    }

    let is_derivative = !reasons.is_empty();
    let reason = reasons.join("; ");
    (is_derivative, reason)
}

/// Apply derivative confidence cap to an AcoustID match.
/// If derivative signals are detected, confidence is capped at 0.4.
pub fn apply_derivative_cap(
    mut result: AcoustIdMatch,
    local_duration: f64,
    file_path: &str,
) -> AcoustIdMatch {
    let (is_derivative, reason) = check_derivative_signals(
        local_duration,
        result.matched_duration_secs,
        file_path,
    );
    if is_derivative {
        result.confidence = result.confidence.min(0.4);
    }
    result.is_derivative = is_derivative;
    result.derivative_reason = reason;
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_derivative_filename_markers() {
        let cases = vec![
            ("/music/Strobe (DJ Edit).mp3", true),
            ("/music/A Milli (SIDEPIECE Remix).mp3", true),
            ("/music/Blue Monday (Re-Drum).mp3", true),
            ("/music/Opus (Extended Mix).mp3", true),
            ("/music/Midnight City.mp3", false),
            ("/music/Track 1.mp3", false),
            ("/music/Some Song (VIP).mp3", true),
            ("/music/Song (Intro Edit).mp3", true),
            ("/music/Song (Acapella).mp3", true),
            ("/music/Song - Bootleg.mp3", true),
            ("/music/Clean Song Name.mp3", false),
        ];
        for (path, expected) in cases {
            let (is_deriv, _) = check_derivative_signals(180.0, Some(180.0), path);
            assert_eq!(is_deriv, expected, "Filename derivative for '{}': expected {}, got {}", path, expected, is_deriv);
        }
    }

    #[test]
    fn test_derivative_duration_mismatch() {
        // Same duration — not derivative
        let (d, _) = check_derivative_signals(180.0, Some(180.0), "/music/Song.mp3");
        assert!(!d, "Same duration should not flag derivative");

        // 33% longer — derivative
        let (d, r) = check_derivative_signals(240.0, Some(180.0), "/music/Song.mp3");
        assert!(d, "33% duration mismatch should flag derivative");
        assert!(r.contains("duration"), "Reason should mention duration");

        // 31s difference — derivative
        let (d, _) = check_derivative_signals(211.0, Some(180.0), "/music/Song.mp3");
        assert!(d, "31s diff should flag derivative");

        // 10s / 5.5% — within tolerance
        let (d, _) = check_derivative_signals(190.0, Some(180.0), "/music/Song.mp3");
        assert!(!d, "10s / 5.5% should not flag derivative");

        // No match duration — can't tell
        let (d, _) = check_derivative_signals(180.0, None, "/music/Song.mp3");
        assert!(!d, "No match duration should not flag derivative");
    }

    #[test]
    fn test_derivative_combined_signals() {
        // Duration mismatch + filename marker
        let (d, r) = check_derivative_signals(300.0, Some(180.0), "/music/Song (Remix).mp3");
        assert!(d);
        assert!(r.contains("duration") && r.contains("filename"), "Should have both reasons: {}", r);
    }

    #[test]
    fn test_confidence_cap() {
        let result = AcoustIdMatch {
            mbid: Some("test".into()),
            matched_title: Some("Original Song".into()),
            matched_artist: Some("Artist".into()),
            matched_duration_secs: Some(180.0),
            confidence: 0.95,
            is_derivative: false,
            derivative_reason: String::new(),
        };

        // Non-derivative: confidence preserved
        let capped = apply_derivative_cap(result.clone(), 180.0, "/music/Song.mp3");
        assert_eq!(capped.confidence, 0.95, "Non-derivative should preserve confidence");
        assert!(!capped.is_derivative);

        // Derivative (duration mismatch): confidence capped at 0.4
        let capped = apply_derivative_cap(result.clone(), 300.0, "/music/Song.mp3");
        assert!(capped.confidence <= 0.4, "Derivative should cap confidence at 0.4, got {}", capped.confidence);
        assert!(capped.is_derivative);

        // Derivative (filename marker): confidence capped
        let capped = apply_derivative_cap(result, 180.0, "/music/Song (Remix).mp3");
        assert!(capped.confidence <= 0.4);
        assert!(capped.is_derivative);
    }
}
