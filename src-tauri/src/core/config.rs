//! Application configuration and path management.
//!
//! Handles library paths (rekordbox/Serato directories), file path validation,
//! and the persistent config stored in ~/Library/Application Support/Cadence/config.json.

use std::sync::Mutex;

// ── Path validation ─────────────────────────────────────────────

/// Get the user's home directory from the HOME env var.
pub fn home_dir() -> String {
    std::env::var("HOME").unwrap_or_else(|_| {
        eprintln!("[warn] HOME env var not set, falling back to /tmp");
        "/tmp".to_string()
    })
}

/// Validate that a file path is within allowed directories.
/// Returns Ok(()) if the path is allowed, Err with message otherwise.
pub fn validate_file_path(file_path: &str) -> Result<(), String> {
    let home = home_dir();
    let allowed_prefixes: Vec<String> = vec![
        format!("{}/Music", home),
        format!("{}/Downloads", home),
        format!("{}/Desktop", home),
        format!("{}/Documents", home),
        format!("{}/Library/Pioneer", home),
        format!("{}/Library/Serato", home),
        format!("{}/Library/Application Support/Cadence", home),
        "/Volumes".to_string(),
    ];
    let path = std::path::Path::new(file_path);
    let canonical = path
        .canonicalize()
        .map_err(|e| format!("Cannot resolve path '{}': {}", file_path, e))?;
    for prefix in &allowed_prefixes {
        if let Ok(canonical_prefix) = std::path::Path::new(prefix).canonicalize() {
            if canonical.starts_with(&canonical_prefix) {
                return Ok(());
            }
        } else {
            continue;
        }
    }
    Err(format!(
        "Path '{}' is outside allowed directories",
        file_path
    ))
}

/// Validate a Serato crate name to prevent path traversal.
pub fn validate_crate_name(name: &str) -> bool {
    !name.is_empty()
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
        && !name.contains('\0')
}

// ── Path config ─────────────────────────────────────────────────

#[derive(serde::Serialize, serde::Deserialize, Clone, Default)]
pub struct PathConfig {
    #[serde(default)]
    pub rekordbox_dir: Option<String>,
    #[serde(default)]
    pub serato_dir: Option<String>,
}

fn config_path() -> std::path::PathBuf {
    let home = home_dir();
    let dir = std::path::PathBuf::from(format!(
        "{}/Library/Application Support/Cadence",
        home
    ));
    let _ = std::fs::create_dir_all(&dir);
    dir.join("config.json")
}

pub fn load_path_config() -> PathConfig {
    let path = config_path();
    match std::fs::read_to_string(&path) {
        Ok(data) => serde_json::from_str(&data).unwrap_or_default(),
        Err(_) => PathConfig::default(),
    }
}

pub fn save_path_config(config: &PathConfig) -> Result<(), String> {
    let path = config_path();
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;
    let tmp = format!("{}.tmp", path.display());
    std::fs::write(&tmp, &json).map_err(|e| format!("Failed to write config: {e}"))?;
    std::fs::rename(&tmp, &path).map_err(|e| format!("Failed to save config: {e}"))?;
    Ok(())
}

static PATH_CONFIG_CACHE: Mutex<Option<PathConfig>> = Mutex::new(None);

pub fn get_cached_path_config() -> PathConfig {
    let guard = PATH_CONFIG_CACHE
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(config) = guard.as_ref() {
        return config.clone();
    }
    drop(guard);
    let config = load_path_config();
    let mut guard = PATH_CONFIG_CACHE.lock().unwrap_or_else(|e| {
        eprintln!("[warn] PATH_CONFIG_CACHE poisoned, recovering");
        e.into_inner()
    });
    *guard = Some(config.clone());
    drop(guard);
    config
}

pub fn invalidate_path_config_cache() {
    let mut guard = PATH_CONFIG_CACHE.lock().unwrap_or_else(|e| {
        eprintln!("[warn] PATH_CONFIG_CACHE poisoned, recovering");
        e.into_inner()
    });
    *guard = None;
}

/// Get the rekordbox directory path (custom or default).
pub fn rb_dir(home: &str) -> String {
    let config = get_cached_path_config();
    config
        .rekordbox_dir
        .unwrap_or_else(|| format!("{}/Library/Pioneer/rekordbox", home))
}

/// Get the Serato directory path (custom or default).
pub fn serato_dir(home: &str) -> String {
    let config = get_cached_path_config();
    config
        .serato_dir
        .unwrap_or_else(|| format!("{}/Music/_Serato_", home))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validate_rejects_nonexistent_path() {
        let result = validate_file_path("/this/path/should/not/exist/cadence-test-zzz");
        assert!(result.is_err(), "nonexistent path must be rejected");
        let msg = result.unwrap_err();
        assert!(msg.contains("Cannot resolve") || msg.contains("outside"));
    }

    #[test]
    fn validate_rejects_path_outside_allowed_dirs() {
        // /etc exists on every macOS install and is outside every allowed prefix.
        let result = validate_file_path("/etc");
        assert!(result.is_err(), "/etc must be rejected");
        assert!(result.unwrap_err().contains("outside allowed directories"));
    }

    #[test]
    fn validate_accepts_path_inside_allowed_dir() {
        // $HOME always exists; $HOME/Music is one of the allowed prefixes.
        // Skip if the directory doesn't materialize on the runner.
        let home = home_dir();
        let music = format!("{}/Music", home);
        if !std::path::Path::new(&music).exists() {
            eprintln!("[test] skipping — {} not present on this host", music);
            return;
        }
        assert!(validate_file_path(&music).is_ok());
    }

    #[test]
    fn validate_crate_name_rejects_traversal() {
        assert!(!validate_crate_name(""));
        assert!(!validate_crate_name(".."));
        assert!(!validate_crate_name("foo/bar"));
        assert!(!validate_crate_name("foo\\bar"));
        assert!(!validate_crate_name("foo\0bar"));
        assert!(validate_crate_name("My Crate"));
    }
}
