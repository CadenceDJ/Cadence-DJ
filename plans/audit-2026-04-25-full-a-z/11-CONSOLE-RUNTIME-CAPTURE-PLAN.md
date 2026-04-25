# Console / Runtime Capture Plan

## Dev-Only Diagnostics

Add a dev-only IPC/browser fixture mode:

- `VITE_DEV_FIXTURE=library-small|library-large|empty|backup-rich|health-red`.
- Mock Tauri commands in one owned module, not ad hoc Playwright scripts.
- Seed deterministic tracks, playlists, health counts, backups, sync conflicts, and export destinations.
- Expose a "Reset fixture state" command.
- Disable production analytics/version calls in this mode.

## Beta-User Diagnostics

Add an in-app "Export Diagnostics" action:

- App version, build channel, OS, architecture.
- Library counts only, not full track names by default.
- Recent Task Center entries and terminal states.
- Recent frontend error boundary events.
- Recent Rust command errors.
- Backup freshness and iCloud availability status.
- Auth state summary without tokens.
- Redaction preview before export.

## Runtime Error Capture

Implement a local ring buffer:

- `window.error`, `unhandledrejection`, React ErrorBoundary events.
- Tauri command failures through typed API facade.
- Task Center transitions.
- Rust stderr summary where available.
- Last 500 entries, persisted locally, cleared by user.

## Policy

- Dev diagnostics can be automatic.
- Beta-user diagnostics must be user-triggered and previewable.
- Never include access tokens, refresh tokens, full home paths, full track lists, or account secrets unless the user explicitly opts in.
