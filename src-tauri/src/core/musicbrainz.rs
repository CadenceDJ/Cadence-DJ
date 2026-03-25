//! MusicBrainz search — extracted from lib.rs.

use super::enrichment::{ProviderMatch, score_match};

/// Search MusicBrainz for a track by title + artist. Returns best match fields.
pub async fn search(client: &reqwest::Client, title: &str, artist: &str) -> Option<ProviderMatch> {
    let query = format!("recording:\"{}\" AND artist:\"{}\"", title.replace('"', ""), artist.replace('"', ""));
    let url = format!(
        "https://musicbrainz.org/ws/2/recording/?query={}&fmt=json&limit=5",
        urlencoding::encode(&query)
    );

    let resp = client.get(&url)
        .header("User-Agent", "Cadence/1.0 (nadim@cadencedj.com)")
        .send().await.ok()?;

    if !resp.status().is_success() { return None; }
    let body: serde_json::Value = resp.json().await.ok()?;
    let recordings = body.get("recordings")?.as_array()?;

    let mut best: Option<(f64, ProviderMatch)> = None;
    for rec in recordings.iter().take(5) {
        let m_title = rec.get("title")?.as_str().unwrap_or("");
        let m_artists: Vec<&str> = rec.get("artist-credit")
            .and_then(|ac| ac.as_array())
            .map(|arr| arr.iter().filter_map(|a| a.get("name").and_then(|n| n.as_str())).collect())
            .unwrap_or_default();
        let m_artist = m_artists.join(", ");
        let m_duration = rec.get("length").and_then(|l| l.as_u64());

        let sc = score_match(title, artist, m_title, &m_artist, None, m_duration);
        if sc < 0.7 { continue; }

        let mut fields = std::collections::HashMap::new();
        if let Some(releases) = rec.get("releases").and_then(|r| r.as_array()) {
            if let Some(rel) = releases.first() {
                if let Some(date) = rel.get("date").and_then(|d| d.as_str()) {
                    if date.len() >= 4 { fields.insert("year".into(), date[..4].to_string()); }
                }
                if let Some(album) = rel.get("title").and_then(|t| t.as_str()) {
                    fields.insert("album".into(), album.to_string());
                }
                if let Some(label_info) = rel.get("label-info").and_then(|li| li.as_array()) {
                    if let Some(label_name) = label_info.first()
                        .and_then(|li| li.get("label"))
                        .and_then(|l| l.get("name"))
                        .and_then(|n| n.as_str())
                    {
                        if !label_name.is_empty() {
                            fields.insert("label".into(), label_name.to_string());
                        }
                    }
                }
            }
        }
        if let Some(isrcs) = rec.get("isrcs").and_then(|i| i.as_array()) {
            if let Some(isrc) = isrcs.first().and_then(|i| i.as_str()) {
                fields.insert("isrc".into(), isrc.to_string());
            }
        }

        let pm = ProviderMatch {
            provider: "musicbrainz".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist,
            score: sc,
            fields,
        };
        if best.as_ref().map(|(s, _)| sc > *s).unwrap_or(true) {
            best = Some((sc, pm));
        }
    }
    best.map(|(_, pm)| pm)
}
