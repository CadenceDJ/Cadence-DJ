//! Pure utility functions with no state dependencies.
//!
//! String normalization, key mapping, duration parsing, path normalization,
//! and other helpers used across multiple modules.

/// Normalize a string for content matching: lowercase, trim, collapse whitespace.
pub fn normalize_str(s: &str) -> String {
    s.to_lowercase()
        .trim()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

/// Round BPM to nearest integer for matching.
pub fn round_bpm(bpm_str: &str) -> String {
    bpm_str
        .parse::<f64>()
        .map(|v| format!("{}", v.round() as i64))
        .unwrap_or_default()
}

/// Parse duration string to seconds for ±2s matching.
/// Handles "M:SS", "MM:SS", "H:MM:SS", or raw seconds.
pub fn parse_duration_secs(dur: &str) -> Option<i64> {
    let parts: Vec<&str> = dur.split(':').collect();
    match parts.len() {
        1 => parts[0].parse::<f64>().ok().map(|v| v as i64),
        2 => {
            let m = parts[0].parse::<i64>().ok()?;
            let s = parts[1].parse::<i64>().ok()?;
            Some(m * 60 + s)
        }
        3 => {
            let h = parts[0].parse::<i64>().ok()?;
            let m = parts[1].parse::<i64>().ok()?;
            let s = parts[2].parse::<i64>().ok()?;
            Some(h * 3600 + m * 60 + s)
        }
        _ => None,
    }
}

/// Bucket duration to nearest 6-second window for pre-filter grouping.
pub fn duration_bucket(dur: &str) -> String {
    match parse_duration_secs(dur) {
        Some(s) => format!("{}", (s / 6) * 6),
        None => String::new(),
    }
}

/// Normalize musical key string for matching.
/// Maps both Camelot notation (e.g., "8A") and standard notation (e.g., "Am")
/// to a canonical lowercase form.
pub fn normalize_key(s: &str) -> String {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    match trimmed.to_uppercase().as_str() {
        "1A" | "ABM" => "abm",
        "1B" | "B" => "b",
        "2A" | "EBM" => "ebm",
        "2B" | "F#" | "GB" => "f#",
        "3A" | "BBM" => "bbm",
        "3B" | "DB" | "C#" => "db",
        "4A" | "FM" => "fm",
        "4B" | "AB" | "G#" => "ab",
        "5A" | "CM" => "cm",
        "5B" | "EB" | "D#" => "eb",
        "6A" | "GM" => "gm",
        "6B" | "BB" | "A#" => "bb",
        "7A" | "DM" => "dm",
        "7B" | "F" => "f",
        "8A" | "AM" => "am",
        "8B" | "C" => "c",
        "9A" | "EM" => "em",
        "9B" | "G" => "g",
        "10A" | "BM" => "bm",
        "10B" | "D" => "d",
        "11A" | "F#M" | "GBM" => "f#m",
        "11B" | "A" => "a",
        "12A" | "DBM" | "C#M" => "c#m",
        "12B" | "E" => "e",
        _ => return trimmed.to_lowercase(),
    }
    .to_string()
}

/// Deterministic cluster ID from sorted file paths (FNV-1a hash).
pub fn cluster_id(paths: &[&str]) -> String {
    use std::collections::BTreeSet;
    let sorted: BTreeSet<&str> = paths.iter().copied().collect();
    let combined = sorted.into_iter().collect::<Vec<_>>().join("|");
    format!("dup-{:016x}", {
        let mut h: u64 = 0xcbf29ce484222325;
        for b in combined.as_bytes() {
            h ^= *b as u64;
            h = h.wrapping_mul(0x100000001b3);
        }
        h
    })
}

/// Escape a string for CSV output.
pub fn csv_escape(s: &str) -> String {
    if s.contains(',') || s.contains('"') || s.contains('\n') {
        format!("\"{}\"", s.replace('"', "\"\""))
    } else {
        s.to_string()
    }
}

/// Decode a file:// URL to a filesystem path.
/// Strips `file://localhost` or `file:///` prefix and percent-decodes.
/// Preserves original case (unlike normalize_path which lowercases).
/// Use this when you need a real filesystem path for I/O operations.
pub fn decode_file_url(p: &str) -> String {
    if p.is_empty() {
        return String::new();
    }
    let s = p.trim();
    let s = if let Some(rest) = s.strip_prefix("file://localhost") {
        rest
    } else if s.starts_with("file:///") {
        &s[7..]
    } else {
        return s.to_string();
    };
    // Percent-decode
    let bytes = s.as_bytes();
    let mut buf: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(
                std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or(""),
                16,
            ) {
                buf.push(val);
                i += 3;
                continue;
            }
        }
        buf.push(bytes[i]);
        i += 1;
    }
    String::from_utf8(buf).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned())
}

/// Normalize a file path for consistent comparison.
/// Handles URL decoding, backslash normalization, case folding.
pub fn normalize_path(p: &str) -> String {
    if p.is_empty() {
        return String::new();
    }
    let s = p.trim().trim_matches('"').trim_matches('\'');
    if s.is_empty() {
        return String::new();
    }
    let s = if let Some(rest) = s.strip_prefix("file://localhost") {
        rest
    } else if s.starts_with("file:///") {
        &s[7..]
    } else {
        s
    };
    let bytes = s.as_bytes();
    let mut buf: Vec<u8> = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(val) = u8::from_str_radix(
                std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or(""),
                16,
            ) {
                buf.push(val);
                i += 3;
                continue;
            }
        }
        buf.push(bytes[i]);
        i += 1;
    }
    let decoded =
        String::from_utf8(buf).unwrap_or_else(|e| String::from_utf8_lossy(e.as_bytes()).into_owned());
    let s = decoded.replace('\\', "/");
    let mut result = String::with_capacity(s.len());
    let mut prev_slash = false;
    for (idx, ch) in s.chars().enumerate() {
        if ch == '/' {
            if !prev_slash || idx == 0 {
                result.push('/');
            }
            prev_slash = true;
        } else {
            prev_slash = false;
            result.push(ch);
        }
    }
    result.to_lowercase()
}

/// Alias for normalize_path — used in membership/playlist context.
pub fn normalize_membership_path(p: &str) -> String {
    normalize_path(p)
}

/// Sanitize a string for safe use in SQL string literals.
/// Kept as reference — all live write paths now use parameterized queries.
#[allow(dead_code)]
pub fn sanitize_sql_string(s: &str) -> String {
    const MAX_SQL_STRING_LEN: usize = 4096;
    let truncated = if s.len() > MAX_SQL_STRING_LEN {
        &s[..MAX_SQL_STRING_LEN]
    } else {
        s
    };

    let cleaned: String = truncated
        .chars()
        .filter(|c| !c.is_control() || *c == '\t' || *c == '\n' || *c == '\r')
        .collect();

    let cleaned = cleaned
        .replace(';', "")
        .replace("--", "")
        .replace("/*", "")
        .replace("*/", "");

    let upper = cleaned.to_uppercase();
    let dangerous_keywords = [
        "ATTACH",
        "DETACH",
        "PRAGMA",
        "LOAD_EXTENSION",
        ".IMPORT",
        ".SHELL",
        ".SYSTEM",
    ];
    for kw in &dangerous_keywords {
        if upper.contains(kw) {
            let mut result = cleaned.clone();
            while {
                let upper_check = result.to_uppercase();
                upper_check.contains(kw)
            } {
                if let Some(pos) = result.to_uppercase().find(kw) {
                    result = format!("{}{}", &result[..pos], &result[pos + kw.len()..]);
                } else {
                    break;
                }
            }
            return result.replace('\'', "''");
        }
    }

    cleaned.replace('\'', "''")
}

/// Sanitize a filename by replacing problematic characters with underscores.
pub fn sanitize_filename(s: &str) -> String {
    let cleaned: String = s
        .chars()
        .map(|c| match c {
            '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
            _ => c,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "Unknown".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Generate a human-readable location label from a file path.
pub fn location_label(path: &str) -> String {
    let home = std::env::var("HOME").unwrap_or_default();
    if path.contains("/Desktop/") || path.starts_with(&format!("{}/Desktop", home)) {
        "Desktop".to_string()
    } else if path.contains("/Downloads/") || path.starts_with(&format!("{}/Downloads", home)) {
        "Downloads".to_string()
    } else if path.contains("/Documents/") || path.starts_with(&format!("{}/Documents", home)) {
        "Documents".to_string()
    } else if path.contains("/Music/Cadence/Organized") {
        "Already Organized".to_string()
    } else if path.contains("/Music/") {
        "Music".to_string()
    } else {
        "Other".to_string()
    }
}

/// Percent-encode a file path for use in rekordbox XML location attributes.
#[allow(dead_code)]
pub fn percent_encode_path(path: &str) -> String {
    let mut out = String::with_capacity(path.len() * 2);
    for b in path.bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'/' => {
                out.push(b as char);
            }
            _ => {
                out.push('%');
                out.push_str(&format!("{:02X}", b));
            }
        }
    }
    out
}

/// Generate a timestamp slug for backup naming (e.g., "2026-03-24-143052").
pub fn timestamp_slug() -> String {
    chrono::Local::now().format("%Y-%m-%d-%H%M%S").to_string()
}

// ─────────────────────────────────────────────────────────────
//  TITLE CLEANING — strip junk, preserve DJ identity
// ─────────────────────────────────────────────────────────────

/// Protected version markers that must NEVER be stripped from a title.
/// These define a DJ track's identity — an edit is not the original song.
#[allow(dead_code)]
const PROTECTED_MARKERS: &[&str] = &[
    "edit", "remix", "rework", "mashup", "bootleg", "vip",
    "intro", "outro", "intro edit", "outro edit",
    "extended mix", "extended", "club mix", "radio edit",
    "instrumental", "acapella", "a cappella",
    "re-drum", "redrum", "flip", "dub", "dub mix", "original mix",
    "feat.", "ft.", "featuring",
];

/// Check if a substring (case-insensitive) is a protected DJ version marker.
#[allow(dead_code)]
fn contains_protected_marker(s: &str) -> bool {
    let lower = s.to_lowercase();
    PROTECTED_MARKERS.iter().any(|m| lower.contains(m))
}

/// Clean a track title by stripping numbering junk while preserving musical identity.
///
/// Strips:
/// - Numbering prefixes: "03 - Strobe" → "Strobe"
/// - Vinyl side markers: "A1 Blue Monday" → "Blue Monday"
/// - Underscores → spaces
/// - Leading/trailing dashes, dots, underscores
/// - Collapses multiple spaces
///
/// Normalizes:
/// - ALL-CAPS or all-lower → Title Case
/// - Preserves mixed-case as-is
///
/// Never strips:
/// - Protected version markers (edit, remix, mashup, bootleg, VIP, etc.)
/// - Parenthesized/bracketed variants: (DJ Edit), [Club Mix], - Remix
///
/// Derive search-input artist and title from a collapsed metadata string.
///
/// Used ONLY when the artist field is empty and the title appears to contain
/// a combined "Artist – Title" structure. This is a search-input recovery
/// heuristic — it improves provider query recall, but does NOT represent
/// authoritative metadata reconstruction. The split is not written to stored tags.
///
/// High-signal patterns for common DJ-style collapsed metadata:
/// - ` – ` (en-dash with spaces) — most common in DJ filenames
/// - ` - ` (hyphen with spaces) — common in file-based imports
/// - ` — ` (em-dash with spaces) — less common but unambiguous
///
/// Returns `None` if no safe split is found (no recognized separator, or
/// either side would be trivially short).
pub fn split_artist_title(collapsed: &str) -> Option<(String, String)> {
    for sep in [" \u{2013} ", " - ", " \u{2014} "] { // en-dash, hyphen, em-dash
        if let Some(pos) = collapsed.find(sep) {
            let artist = collapsed[..pos].trim();
            let title = collapsed[pos + sep.len()..].trim();
            if artist.len() >= 2 && title.len() >= 2 {
                return Some((artist.to_string(), title.to_string()));
            }
        }
    }
    None
}

/// Returns empty string if cleaning leaves < 2 chars (needs fingerprint identification).
pub fn clean_track_title(title: &str) -> String {
    if title.trim().is_empty() {
        return String::new();
    }

    let mut s = title.to_string();

    // Replace underscores with spaces
    s = s.replace('_', " ");

    // Pure number titles (e.g. "01", "1", "001") are junk
    if s.trim().chars().all(|c| c.is_ascii_digit()) {
        return String::new();
    }

    // Strip numbering prefix: "03 - Strobe" or "03. Strobe" or "03  Strobe"
    // Pattern: 1-3 digits followed by separator (. - space) then content
    if let Some(caps) = strip_numbering_prefix(&s) {
        s = caps;
    }

    // Strip vinyl side markers: "A1 Blue Monday", "B2. Track Name"
    // Pattern: single letter + optional digit + separator
    if let Some(caps) = strip_vinyl_prefix(&s) {
        s = caps;
    }

    // Trim leading/trailing junk characters
    s = s
        .trim_matches(|c: char| c == '-' || c == '.' || c == '_' || c.is_whitespace())
        .to_string();

    // Collapse multiple spaces
    let parts: Vec<&str> = s.split_whitespace().collect();
    s = parts.join(" ");

    // If cleaning left < 2 chars, this title needs fingerprint identification
    if s.len() < 2 {
        return String::new();
    }

    // Normalize case: ALL-CAPS or all-lower → Title Case, preserve mixed-case
    s = normalize_title_case(&s);

    s
}

/// Strip a numbering prefix like "03 - ", "1. ", "001 " from the start.
/// Returns None if no prefix found or if stripping would remove protected content.
fn strip_numbering_prefix(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let len = bytes.len();

    // Find leading digits (1-3)
    let mut i = 0;
    while i < len && i < 3 && bytes[i].is_ascii_digit() {
        i += 1;
    }
    if i == 0 || i >= len {
        return None;
    }

    // Skip separator: one or more of (. - space)
    let mut j = i;
    while j < len && (bytes[j] == b'.' || bytes[j] == b'-' || bytes[j] == b' ') {
        j += 1;
    }

    // Must have consumed at least one separator char beyond the digits
    if j == i || j >= len {
        return None;
    }

    let remainder = s[j..].trim();
    if remainder.len() < 2 {
        return None;
    }

    Some(remainder.to_string())
}

/// Strip a vinyl side marker like "A1 ", "B2. " from the start.
fn strip_vinyl_prefix(s: &str) -> Option<String> {
    let bytes = s.as_bytes();
    let len = bytes.len();

    if len < 2 {
        return None;
    }

    // First char must be A-Z (uppercase)
    if !bytes[0].is_ascii_uppercase() {
        return None;
    }

    let mut i = 1;

    // Optional digit
    if i < len && bytes[i].is_ascii_digit() {
        i += 1;
    }

    // Must have separator after the marker
    if i >= len {
        return None;
    }

    // Skip separator
    let mut j = i;
    while j < len && (bytes[j] == b'.' || bytes[j] == b'-' || bytes[j] == b' ') {
        j += 1;
    }

    // Must have consumed at least one separator
    if j == i || j >= len {
        return None;
    }

    let remainder = s[j..].trim();
    if remainder.len() < 2 {
        return None;
    }

    // Don't strip if the "prefix" is actually part of a word (e.g., "Am I Wrong")
    // Heuristic: if the letter + no digit + space → could be a word start
    if i == 1 && bytes[1] == b' ' {
        // Single letter + space — could be "A Blue Monday" (vinyl) or "A Milli" (real title)
        // Only strip if the letter is A-F (vinyl sides) and the next word is capitalized
        if bytes[0] > b'F' {
            return None;
        }
    }

    Some(remainder.to_string())
}

/// Normalize title case: ALL-CAPS or all-lower → Title Case. Mixed-case stays as-is.
fn normalize_title_case(s: &str) -> String {
    let has_upper = s.chars().any(|c| c.is_uppercase());
    let has_lower = s.chars().any(|c| c.is_lowercase());

    if has_upper && has_lower {
        // Mixed case — preserve as-is (user or service intentionally cased it)
        return s.to_string();
    }

    // ALL-CAPS or all-lower → Title Case
    let mut result = String::with_capacity(s.len());
    let mut capitalize_next = true;

    for c in s.chars() {
        if c.is_whitespace() || c == '(' || c == '[' || c == '-' {
            capitalize_next = true;
            result.push(c);
        } else if capitalize_next {
            result.extend(c.to_uppercase());
            capitalize_next = false;
        } else {
            result.extend(c.to_lowercase());
            capitalize_next = false;
        }
    }

    result
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_clean_numbering_prefix() {
        assert_eq!(clean_track_title("03 - Strobe DJ Edit"), "Strobe DJ Edit");
        assert_eq!(clean_track_title("1. Blue Monday"), "Blue Monday");
        assert_eq!(clean_track_title("001 Midnight City"), "Midnight City");
    }

    #[test]
    fn test_clean_vinyl_prefix() {
        assert_eq!(clean_track_title("A1 Blue Monday (Re-Drum)"), "Blue Monday (Re-Drum)");
        assert_eq!(clean_track_title("B2. Some Track"), "Some Track");
    }

    #[test]
    fn test_clean_underscores() {
        assert_eq!(clean_track_title("01_midnight_city_extended"), "Midnight City Extended");
    }

    #[test]
    fn test_effectively_empty_after_cleaning() {
        // "01" strips to empty (numbering only, no content after)
        assert_eq!(clean_track_title("01"), "");
        // Empty input stays empty
        assert_eq!(clean_track_title(""), "");
        // "Track 1" is handled by is_effectively_empty_title (detection),
        // not clean_track_title (cleaning). The cleaner doesn't know this
        // is a placeholder — it looks like a valid two-word title.
        // The pipeline should: clean first → then check is_effectively_empty.
        assert_eq!(clean_track_title("Track 1"), "Track 1");
    }

    #[test]
    fn test_preserve_version_markers() {
        assert_eq!(clean_track_title("04 - Opus (Club Mix)"), "Opus (Club Mix)");
        assert_eq!(clean_track_title("03 - strobe dj edit"), "Strobe Dj Edit");
    }

    #[test]
    fn test_case_normalization() {
        assert_eq!(clean_track_title("STROBE (INTRO EDIT)"), "Strobe (Intro Edit)");
        assert_eq!(clean_track_title("already Mixed Case"), "already Mixed Case");
    }

    #[test]
    fn test_no_change_needed() {
        assert_eq!(clean_track_title("Perfect Title"), "Perfect Title");
        assert_eq!(clean_track_title("Blue Monday (Re-Drum)"), "Blue Monday (Re-Drum)");
    }

    #[test]
    fn test_spec_examples() {
        // All examples from METADATA-RECOVERY-SPEC.md §2.1
        assert_eq!(clean_track_title("A1 Blue Monday (Re-Drum)"), "Blue Monday (Re-Drum)");
        assert_eq!(clean_track_title("01_midnight_city_extended"), "Midnight City Extended");
        assert_eq!(clean_track_title("04 - Opus (Club Mix)"), "Opus (Club Mix)");
        assert_eq!(clean_track_title("STROBE (INTRO EDIT)"), "Strobe (Intro Edit)");
    }

    #[test]
    fn test_decode_file_url() {
        // rekordbox-style file://localhost URL
        assert_eq!(
            decode_file_url("file://localhost/Users/nadim/Music/DJ%20Music/track.mp3"),
            "/Users/nadim/Music/DJ Music/track.mp3"
        );
        // file:/// URL
        assert_eq!(
            decode_file_url("file:///Users/nadim/Music/track.mp3"),
            "/Users/nadim/Music/track.mp3"
        );
        // Already a filesystem path — returned unchanged
        assert_eq!(
            decode_file_url("/Users/nadim/Music/track.mp3"),
            "/Users/nadim/Music/track.mp3"
        );
        // Preserves case (unlike normalize_path)
        assert_eq!(
            decode_file_url("file://localhost/Users/Nadim/Music/Track.mp3"),
            "/Users/Nadim/Music/Track.mp3"
        );
        // Percent-encoded unicode
        assert_eq!(
            decode_file_url("file://localhost/Music/%E6%97%A5%E6%9C%AC%E8%AA%9E.mp3"),
            "/Music/日本語.mp3"
        );
        // Percent-encoded ampersand
        assert_eq!(
            decode_file_url("file://localhost/Music/%26ME%20-%20Track.mp3"),
            "/Music/&ME - Track.mp3"
        );
        // Empty
        assert_eq!(decode_file_url(""), "");
    }

    #[test]
    fn test_split_artist_title_positive() {
        // En-dash — the known failing case
        let r = split_artist_title("&ME, Black Coffee \u{2013} The Rapture Pt.III");
        assert_eq!(r, Some(("&ME, Black Coffee".into(), "The Rapture Pt.III".into())));

        // Hyphen
        let r = split_artist_title("FAWSA - Dirty Cash (Money Talks)");
        assert_eq!(r, Some(("FAWSA".into(), "Dirty Cash (Money Talks)".into())));

        // Em-dash
        let r = split_artist_title("Solomun \u{2014} After Rain Comes Sun");
        assert_eq!(r, Some(("Solomun".into(), "After Rain Comes Sun".into())));
    }

    #[test]
    fn test_split_artist_title_negative() {
        // No separator at all
        assert_eq!(split_artist_title("The Rapture Pt.III"), None);

        // Empty string
        assert_eq!(split_artist_title(""), None);

        // Dash at very start — left side too short
        assert_eq!(split_artist_title("A - Something Else"), None);

        // No spaces around dash — not a safe separator
        assert_eq!(split_artist_title("Run-DMC Greatest Hits"), None);

        // Only whitespace
        assert_eq!(split_artist_title("   "), None);

        // Title with parenthetical dash (no space-dash-space at root)
        assert_eq!(split_artist_title("Track Name (Re-Drum)"), None);
    }

    #[test]
    fn test_protected_markers_survive() {
        // Version markers must survive cleaning
        let markers = vec![
            "remix", "edit", "bootleg", "VIP", "instrumental",
            "acapella", "extended mix", "club mix", "radio edit",
            "re-drum", "redrum", "flip", "dub", "mashup", "rework",
        ];
        for marker in markers {
            let input = format!("03 - Some Track ({})", marker);
            let cleaned = clean_track_title(&input);
            let lower = cleaned.to_lowercase();
            assert!(lower.contains(&marker.to_lowercase()),
                "Marker '{}' was stripped from '{}' → '{}'", marker, input, cleaned);
        }
    }
}
