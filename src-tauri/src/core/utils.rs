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
/// Defense-in-depth for sqlcipher CLI context.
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
