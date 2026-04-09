//! Provider credential store — extracted from lib.rs.
//!
//! Single consolidated JSON credential bundle stored in macOS Keychain (release)
//! or file (dev). All provider credentials go through this module.
//! Beatport/MusicBrainz/Discogs search functions will be moved here in later steps.

use std::sync::Mutex;

const KEYCHAIN_SERVICE: &str = "com.cadencedj.app";
const CREDENTIALS_KEY: &str = "credentials";

static CRED_CACHE: std::sync::LazyLock<Mutex<Option<serde_json::Value>>> =
    std::sync::LazyLock::new(|| Mutex::new(None));

fn credentials_file_path() -> std::path::PathBuf {
    let home = std::env::var("HOME").unwrap_or_default();
    let dir = format!("{}/Library/Application Support/Cadence", home);
    let _ = std::fs::create_dir_all(&dir);
    std::path::PathBuf::from(dir).join(".credentials.json")
}

fn is_dev_build() -> bool {
    cfg!(debug_assertions)
}

fn credentials_read_file() -> serde_json::Value {
    let path = credentials_file_path();
    std::fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::json!({}))
}

fn credentials_write_file(creds: &serde_json::Value) -> Result<(), String> {
    let path = credentials_file_path();
    let json_str = serde_json::to_string_pretty(creds)
        .map_err(|e| format!("credential serialize: {e}"))?;
    std::fs::write(&path, json_str)
        .map_err(|e| format!("credential file write: {e}"))?;
    Ok(())
}

fn credentials_read() -> serde_json::Value {
    let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(ref cached) = *guard {
        return cached.clone();
    }
    let creds = if is_dev_build() {
        credentials_read_file()
    } else {
        (|| -> Option<serde_json::Value> {
            let entry = keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY).ok()?;
            let json_str = entry.get_password().ok()?;
            serde_json::from_str(&json_str).ok()
        })().unwrap_or_else(|| serde_json::json!({}))
    };
    *guard = Some(creds.clone());
    creds
}

fn credentials_write(creds: &serde_json::Value) -> Result<(), String> {
    if is_dev_build() {
        credentials_write_file(creds)?;
    } else {
        let json_str = serde_json::to_string(creds)
            .map_err(|e| format!("credential serialize: {e}"))?;
        let entry = keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY)
            .map_err(|e| format!("keychain init: {e}"))?;
        entry.set_password(&json_str)
            .map_err(|e| format!("keychain write: {e}"))?;
    }
    let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
    *guard = Some(creds.clone());
    Ok(())
}

// ── Public API ──────────────────────────────────────────────────

pub fn credential_get(provider: &str, field: &str) -> Option<String> {
    let creds = credentials_read();
    creds.get(provider)?.get(field)?.as_str().map(|s| s.to_string())
}

pub fn credential_set(provider: &str, field: &str, value: &str) -> Result<(), String> {
    let mut creds = credentials_read();
    let provider_obj = creds.as_object_mut()
        .ok_or("credentials not an object")?
        .entry(provider)
        .or_insert_with(|| serde_json::json!({}));
    provider_obj.as_object_mut()
        .ok_or("provider entry not an object")?
        .insert(field.to_string(), serde_json::Value::String(value.to_string()));
    credentials_write(&creds)
}

pub fn credential_set_provider(provider: &str, data: &serde_json::Value) -> Result<(), String> {
    let mut creds = credentials_read();
    creds.as_object_mut()
        .ok_or("credentials not an object")?
        .insert(provider.to_string(), data.clone());
    credentials_write(&creds)
}

pub fn credential_remove_provider(provider: &str) -> Result<(), String> {
    let mut creds = credentials_read();
    if let Some(obj) = creds.as_object_mut() {
        obj.remove(provider);
    }
    credentials_write(&creds)
}

pub fn credential_has(provider: &str) -> bool {
    let creds = credentials_read();
    creds.get(provider).and_then(|v| v.as_object()).map(|o| !o.is_empty()).unwrap_or(false)
}

pub fn credentials_init_and_migrate() {
    let mut creds = if is_dev_build() {
        eprintln!("[credentials] dev mode — using file-based store (no keychain prompts)");
        credentials_read_file()
    } else {
        let entry = match keyring::Entry::new(KEYCHAIN_SERVICE, CREDENTIALS_KEY) {
            Ok(e) => e,
            Err(_) => {
                let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
                *guard = Some(serde_json::json!({}));
                return;
            }
        };
        match entry.get_password() {
            Ok(json_str) => {
                serde_json::from_str::<serde_json::Value>(&json_str)
                    .unwrap_or_else(|_| serde_json::json!({}))
            }
            Err(_) => serde_json::json!({}),
        }
    };

    {
        let mut guard = CRED_CACHE.lock().unwrap_or_else(|e| e.into_inner());
        *guard = Some(creds.clone());
    }

    // Legacy migration removed in v0.9.6 — legacy keychain entries (beatport_token,
    // discogs_key, discogs_secret) predate v0.8 and no longer exist in the wild.
    // Removing this eliminates 3 keychain access prompts on first launch.

    eprintln!("[credentials] initialized ({} providers, store={})",
        creds.as_object().map(|o| o.len()).unwrap_or(0),
        if is_dev_build() { "file" } else { "keychain" });
}
