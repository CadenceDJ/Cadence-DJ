//! Beatport API — OAuth login, search, token management.
//! Extracted from lib.rs. Uses credential store from core::credentials.

use super::credentials::{credential_get, credential_set_provider, credential_remove_provider, credential_has};
use super::enrichment::{ProviderMatch, score_match};

const BEATPORT_API: &str = "https://api.beatport.com/v4";

/// Scrape the public client_id from Beatport's docs page.
async fn get_client_id(client: &reqwest::Client) -> Result<String, String> {
    let docs_html = client.get(format!("{}/docs/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .send().await.map_err(|e| format!("Beatport docs fetch: {e}"))?
        .text().await.map_err(|e| format!("Beatport docs read: {e}"))?;

    let re = regex::Regex::new(r#"src=["'](.*?\.js)["']"#)
        .map_err(|e| format!("regex: {e}"))?;

    for cap in re.captures_iter(&docs_html) {
        let script_path = &cap[1];
        let script_url = if script_path.starts_with("http") {
            script_path.to_string()
        } else {
            format!("https://api.beatport.com{}", script_path)
        };
        if let Ok(resp) = client.get(&script_url)
            .header("User-Agent", "Cadence/1.0")
            .send().await
        {
            if let Ok(js) = resp.text().await {
                use std::sync::OnceLock;
                static CID_RE: OnceLock<regex::Regex> = OnceLock::new();
                let cid_re = CID_RE.get_or_init(|| regex::Regex::new(r#"API_CLIENT_ID:\s*['"]([^'"]+)['"]"#).expect("valid regex literal"));
                if let Some(m) = cid_re.captures(&js) {
                    return Ok(m[1].to_string());
                }
            }
        }
    }
    Err("Could not find Beatport client_id in docs".into())
}

/// Get a valid Beatport access token, refreshing if expired.
pub async fn get_token(client: &reqwest::Client) -> Result<String, String> {
    let access_token = credential_get("beatport", "access_token").unwrap_or_default();
    let refresh_token = credential_get("beatport", "refresh_token").unwrap_or_default();

    if access_token.is_empty() {
        return Err("beatport_not_connected".into());
    }

    let test = client.get(format!("{}/auth/me/", BEATPORT_API))
        .header("Authorization", format!("Bearer {}", access_token))
        .header("User-Agent", "Cadence/1.0")
        .send().await;

    if let Ok(resp) = test {
        if resp.status().is_success() {
            return Ok(access_token);
        }
    }

    if refresh_token.is_empty() {
        return Err("beatport_token_expired".into());
    }

    eprintln!("[beatport] access token expired, refreshing...");
    let client_id = get_client_id(client).await?;
    let params = [
        ("grant_type", "refresh_token"),
        ("refresh_token", &refresh_token),
        ("client_id", &client_id),
    ];

    let resp = client.post(format!("{}/auth/o/token/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .form(&params)
        .send().await
        .map_err(|e| format!("Beatport refresh: {e}"))?;

    if !resp.status().is_success() {
        return Err("beatport_token_expired".into());
    }

    let new_token: serde_json::Value = resp.json().await
        .map_err(|e| format!("Beatport refresh parse: {e}"))?;

    credential_set_provider("beatport", &new_token)
        .map_err(|e| format!("store refreshed token: {e}"))?;

    eprintln!("[beatport] token refreshed successfully");
    Ok(new_token["access_token"].as_str().unwrap_or("").to_string())
}

/// Login to Beatport with username + password.
pub async fn login(username: String, password: String) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .cookie_store(true)
        .build()
        .map_err(|e| format!("HTTP client: {e}"))?;

    let client_id = get_client_id(&client).await?;

    let login_body = serde_json::json!({ "username": username, "password": password });
    let login_resp = client.post(format!("{}/auth/login/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .json(&login_body)
        .send().await
        .map_err(|e| format!("Beatport login: {e}"))?;

    if !login_resp.status().is_success() {
        let body = login_resp.text().await.unwrap_or_default();
        return Err(format!("Beatport login failed: {}", body));
    }

    let redirect_uri = format!("{}/auth/o/post-message/", BEATPORT_API);
    let auth_url = format!(
        "{}/auth/o/authorize/?response_type=code&client_id={}&redirect_uri={}",
        BEATPORT_API, urlencoding::encode(&client_id), urlencoding::encode(&redirect_uri)
    );

    let auth_resp = client.get(&auth_url)
        .header("User-Agent", "Cadence/1.0")
        .send().await
        .map_err(|e| format!("Beatport authorize: {e}"))?;

    let location = auth_resp.headers().get("location")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string());

    let code = if let Some(loc) = location {
        url::Url::parse(&loc)
            .or_else(|_| url::Url::parse(&format!("{}{}", BEATPORT_API, loc)))
            .ok()
            .and_then(|u| u.query_pairs().find(|(k, _)| k == "code").map(|(_, v)| v.to_string()))
    } else {
        let body = auth_resp.text().await.unwrap_or_default();
        let code_re = regex::Regex::new(r#"code=([^&"]+)"#).ok();
        code_re.and_then(|re| re.captures(&body).map(|c| c[1].to_string()))
    };

    let code = code.ok_or("Could not get authorization code from Beatport")?;

    let token_params = [
        ("code", code.as_str()),
        ("grant_type", "authorization_code"),
        ("redirect_uri", &redirect_uri),
        ("client_id", &client_id),
    ];

    let token_resp = client.post(format!("{}/auth/o/token/", BEATPORT_API))
        .header("User-Agent", "Cadence/1.0")
        .form(&token_params)
        .send().await
        .map_err(|e| format!("Beatport token exchange: {e}"))?;

    if !token_resp.status().is_success() {
        let body = token_resp.text().await.unwrap_or_default();
        return Err(format!("Beatport token exchange failed: {}", body));
    }

    let token_data: serde_json::Value = token_resp.json().await
        .map_err(|e| format!("Token parse: {e}"))?;

    credential_set_provider("beatport", &token_data)
        .map_err(|e| format!("store token: {e}"))?;

    eprintln!("[beatport] login successful, token stored");
    Ok(serde_json::json!({
        "success": true,
        "username": username,
        "scope": token_data["scope"],
    }))
}

/// Disconnect Beatport.
pub fn disconnect() -> Result<(), String> {
    credential_remove_provider("beatport")
}

/// Search Beatport API v4.
pub async fn search(query: String, limit: Option<u32>) -> Result<serde_json::Value, String> {
    let limit = limit.unwrap_or(12).min(25);
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(30))
        .build().map_err(|e| format!("HTTP client error: {e}"))?;
    let token = get_token(&client).await?;

    let url = format!(
        "{}/catalog/search/?q={}&type=tracks&per_page={}",
        BEATPORT_API, urlencoding::encode(&query), limit
    );

    let resp = client.get(&url)
        .header("Authorization", format!("Bearer {}", token))
        .header("User-Agent", "Cadence/1.0")
        .send().await
        .map_err(|e| format!("Beatport API error: {e}"))?;

    if resp.status() == reqwest::StatusCode::UNAUTHORIZED {
        return Err("beatport_token_expired".into());
    }
    if !resp.status().is_success() {
        return Err(format!("Beatport API returned {}", resp.status()));
    }

    let body: serde_json::Value = resp.json().await
        .map_err(|e| format!("Beatport response parse error: {e}"))?;

    let mut results = Vec::new();
    if let Some(tracks) = body.get("tracks") {
        let track_entries: Vec<&serde_json::Value> = if let Some(obj) = tracks.as_object() {
            obj.values().collect()
        } else if let Some(arr) = tracks.as_array() {
            arr.iter().collect()
        } else {
            vec![]
        };

        for t in track_entries {
            let artists: Vec<&str> = t.get("artists")
                .and_then(|a| a.as_array())
                .map(|arr| arr.iter().filter_map(|a| a.get("name").and_then(|n| n.as_str())).collect())
                .unwrap_or_default();

            let key_str = t.get("key").and_then(|k| {
                let num = k.get("camelot_number").and_then(|n| n.as_u64())?;
                let letter = k.get("camelot_letter").and_then(|l| l.as_str())?;
                Some(format!("{}{}", num, letter))
            });

            let artwork = t.get("image")
                .and_then(|img| img.get("dynamic_uri"))
                .and_then(|u| u.as_str())
                .map(|u| u.replace("{w}x{h}", "500x500"))
                .unwrap_or_default();

            let store_url = format!(
                "https://www.beatport.com/track/{}/{}",
                t.get("slug").and_then(|s| s.as_str()).unwrap_or(""),
                t.get("id").and_then(|id| id.as_u64()).unwrap_or(0)
            );

            results.push(serde_json::json!({
                "source": "beatport",
                "title": t.get("name").and_then(|n| n.as_str()).unwrap_or(""),
                "artist": artists.join(", "),
                "album": t.get("release").and_then(|r| r.get("name")).and_then(|n| n.as_str()).unwrap_or(""),
                "genre": t.get("genre").and_then(|g| g.get("name")).and_then(|n| n.as_str()).unwrap_or(""),
                "year": t.get("publish_date").and_then(|d| d.as_str()).and_then(|s| s.get(..4)).and_then(|y| y.parse::<u32>().ok()),
                "duration_ms": t.get("length_ms").and_then(|l| l.as_u64()),
                "artwork_url": artwork,
                "store_url": store_url,
                "preview_url": t.get("sample_url").and_then(|u| u.as_str()).unwrap_or(""),
                "track_number": null,
                "isrc": t.get("isrc").and_then(|i| i.as_str()),
                "label": t.get("label").and_then(|l| l.get("name")).and_then(|n| n.as_str()),
                "bpm": t.get("bpm").and_then(|b| b.as_f64()),
                "key": key_str,
                "popularity": null,
                "is_dj_edit": t.get("is_dj_edit").and_then(|b| b.as_bool()).unwrap_or(false),
            }));
        }
    }

    Ok(serde_json::json!({ "results": results }))
}

/// Check if Beatport credentials exist.
pub fn status() -> serde_json::Value {
    let connected = credential_has("beatport");
    serde_json::json!({ "connected": connected })
}

/// Parse Beatport search results into ProviderMatch format for enrichment.
pub fn results_to_match(results: &serde_json::Value, title: &str, artist: &str) -> Option<ProviderMatch> {
    let results_arr = results.get("results")?.as_array()?;

    let mut best: Option<(f64, ProviderMatch)> = None;
    for r in results_arr.iter().take(5) {
        let m_title = r.get("title").and_then(|t| t.as_str()).unwrap_or("");
        let m_artist = r.get("artist").and_then(|a| a.as_str()).unwrap_or("");
        let m_duration = r.get("duration_ms").and_then(|d| d.as_u64());

        let sc = score_match(title, artist, m_title, m_artist, None, m_duration);
        if sc < 0.7 { continue; }

        let mut fields = std::collections::HashMap::new();
        if let Some(bpm) = r.get("bpm").and_then(|b| b.as_f64()) {
            if bpm > 0.0 { fields.insert("bpm".into(), format!("{:.1}", bpm)); }
        }
        if let Some(key) = r.get("key").and_then(|k| k.as_str()) {
            if !key.is_empty() { fields.insert("key".into(), key.to_string()); }
        }
        if let Some(genre) = r.get("genre").and_then(|g| g.as_str()) {
            if !genre.is_empty() { fields.insert("genre".into(), genre.to_string()); }
        }
        if let Some(label) = r.get("label").and_then(|l| l.as_str()) {
            if !label.is_empty() { fields.insert("label".into(), label.to_string()); }
        }
        if let Some(year) = r.get("year").and_then(|y| y.as_u64()) {
            if year > 0 { fields.insert("year".into(), year.to_string()); }
        }
        if let Some(album) = r.get("album").and_then(|a| a.as_str()) {
            if !album.is_empty() { fields.insert("album".into(), album.to_string()); }
        }
        if let Some(isrc) = r.get("isrc").and_then(|i| i.as_str()) {
            if !isrc.is_empty() { fields.insert("isrc".into(), isrc.to_string()); }
        }
        // Pass through artwork/store/preview URLs for richer enrichment display
        if let Some(art) = r.get("artwork_url").and_then(|a| a.as_str()) {
            if !art.is_empty() { fields.insert("artwork_url".into(), art.to_string()); }
        }
        if let Some(url) = r.get("store_url").and_then(|u| u.as_str()) {
            if !url.is_empty() { fields.insert("store_url".into(), url.to_string()); }
        }
        if let Some(prev) = r.get("preview_url").and_then(|p| p.as_str()) {
            if !prev.is_empty() { fields.insert("preview_url".into(), prev.to_string()); }
        }

        let pm = ProviderMatch {
            provider: "beatport".into(),
            matched_title: m_title.to_string(),
            matched_artist: m_artist.to_string(),
            score: sc,
            fields,
        };
        if best.as_ref().map(|(s, _)| sc > *s).unwrap_or(true) {
            best = Some((sc, pm));
        }
    }
    best.map(|(_, pm)| pm)
}
