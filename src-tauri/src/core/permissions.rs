//! Filesystem-access priming for macOS TCC.
//!
//! When Cadence runs under hardened runtime without the sandbox, macOS shows
//! TCC dialogs the first time the app reads a protected location (Music,
//! Downloads, Desktop, Removable Volumes). `prime_filesystem_access` walks
//! one sentinel path per scope so the user sees all four dialogs in one
//! batch — typically during onboarding — instead of mid-task.

use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScopeStatus {
    pub scope: &'static str,
    pub granted: bool,
    pub error: Option<String>,
}

#[tauri::command]
pub async fn prime_filesystem_access() -> Vec<ScopeStatus> {
    tokio::task::spawn_blocking(|| {
        let home = std::env::var("HOME").unwrap_or_default();
        let scopes: [(&'static str, String); 4] = [
            ("music", format!("{}/Music", home)),
            ("downloads", format!("{}/Downloads", home)),
            ("desktop", format!("{}/Desktop", home)),
            ("volumes", "/Volumes".to_string()),
        ];

        scopes
            .iter()
            .map(|(scope, path)| match std::fs::read_dir(path) {
                Ok(_) => ScopeStatus {
                    scope,
                    granted: true,
                    error: None,
                },
                Err(e) => ScopeStatus {
                    scope,
                    granted: false,
                    error: Some(e.to_string()),
                },
            })
            .collect()
    })
    .await
    .unwrap_or_else(|e| {
        eprintln!("[permissions] prime_filesystem_access task panicked: {e}");
        Vec::new()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn returns_one_entry_per_scope() {
        let result = prime_filesystem_access().await;
        assert_eq!(result.len(), 4);
        let scopes: Vec<&str> = result.iter().map(|s| s.scope).collect();
        assert_eq!(scopes, ["music", "downloads", "desktop", "volumes"]);
    }

    #[tokio::test]
    async fn never_panics_on_missing_paths() {
        // Even on a CI runner without ~/Music, the call must not panic.
        // The granted flag will reflect read_dir's actual result; we only
        // assert that the call returns at all.
        let _ = prime_filesystem_access().await;
    }
}
