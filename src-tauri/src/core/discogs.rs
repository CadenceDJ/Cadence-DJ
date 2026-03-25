//! Discogs search — extracted from lib.rs.

use super::credentials::credential_get;
use super::enrichment::{ProviderMatch, score_match};

/// Search Discogs for a track by title + artist. Returns genre/style/label/year.
pub async fn search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    let key = credential_get("discogs", "key")?;
    let secret = credential_get("discogs", "secret")?;

    let query = format!("{} {}", artist, title);
    let url = format!(
        "https://api.discogs.com/database/search?q={}&type=release&per_page=5&key={}&secret={}",
        urlencoding::encode(&query), urlencoding::encode(&key), urlencoding::encode(&secret)
    );

    let resp = client.get(&url)
        .header("User-Agent", "Cadence/1.0")
        .send().await.ok()?;

    if !resp.status().is_success() { return None; }
    let body: serde_json::Value = resp.json().await.ok()?;
    let results = body.get("results")?.as_array()?;

    for r in results.iter().take(5) {
        let r_title = r.get("title").and_then(|t| t.as_str()).unwrap_or("");
        let parts: Vec<&str> = r_title.splitn(2, " - ").collect();
        let (m_artist, m_title) = if parts.len() == 2 {
            (parts[0], parts[1])
        } else {
            ("", r_title)
        };

        let sc = score_match(title, artist, m_title, m_artist, None, None);
        if sc < 0.65 { continue; }

        let mut fields = std::collections::HashMap::new();
        if let Some(genres) = r.get("genre").and_then(|g| g.as_array()) {
            let genre_str: Vec<&str> = genres.iter().filter_map(|g| g.as_str()).collect();
            if !genre_str.is_empty() { fields.insert("genre".into(), genre_str.join(", ")); }
        }
        if let Some(styles) = r.get("style").and_then(|s| s.as_array()) {
            let style_str: Vec<&str> = styles.iter().filter_map(|s| s.as_str()).collect();
            if !style_str.is_empty() && !fields.contains_key("genre") {
                fields.insert("genre".into(), style_str.join(", "));
            }
        }
        if let Some(labels) = r.get("label").and_then(|l| l.as_array()) {
            if let Some(label) = labels.first().and_then(|l| l.as_str()) {
                fields.insert("label".into(), label.to_string());
            }
        }
        if let Some(year) = r.get("year").and_then(|y| y.as_str()) {
            if !year.is_empty() && year != "0" { fields.insert("year".into(), year.to_string()); }
        }
        if let Some(country) = r.get("country").and_then(|c| c.as_str()) {
            fields.insert("country".into(), country.to_string());
        }

        return Some(ProviderMatch {
            provider: "discogs".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist.to_string(),
            score: sc,
            fields,
        });
    }
    None
}
