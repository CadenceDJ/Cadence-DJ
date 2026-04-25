# Performance / Diagnostics Findings

## Performance

1. Production bundle is oversized.
   - Evidence: `npm run build` produced `index-C6tQ0j0n.js 889.68 kB` and `index-C5tMDvFg.css 419.25 kB`; Vite emitted chunk warning.
   - Severity: Medium.
   - Impact: Slower cold start, more memory pressure, harder update payload.
   - Action: route/panel code splitting; lazy-load heavy panels and audio.
   - Patch vs rewrite: performance project.
   - Classification: 1.0 blocker.

2. Audio assets are bundled into the app payload.
   - Evidence: `allow-access` wav 1.58 MB and `splash-chime` wav 1.84 MB in build output.
   - Severity: Low-Medium.
   - Impact: Unnecessary baseline payload and memory pressure.
   - Action: compress/stream/lazy-load or use native system sounds where appropriate.
   - Classification: 1.0 should-fix.

3. Large-library runtime is promising but not fully measured.
   - Evidence: real Tauri run loaded 19,385 tracks / 450 playlists in ~635 ms from Rust reader, but UI emitted duplicate-key errors; no full TTI trace.
   - Severity: High.
   - Impact: The backend read is fast, but UI correctness and responsiveness need measurement.
   - Action: add 40k-track fixture performance trace and FPS/TTI capture.
   - Classification: 1.0 blocker.

## Diagnostics

1. Dev browser logs are noisy.
   - Evidence: plain Vite produced Tauri API errors; mocked browser produced CORS errors for version/analytics.
   - Impact: Real UI errors are buried.
   - Action: dev-only IPC mock and dev gating for analytics/version checks.
   - Classification: 0.9.7 should-fix.

2. Beta users lack a diagnostics bundle.
   - Evidence: no exportable local logs/task/error bundle found.
   - Impact: Support depends on screenshots and copied errors.
   - Action: add redacted diagnostics export.
   - Classification: 0.9.7 should-fix.

3. Rust warnings remain.
   - Evidence: `cargo check --lib` passed with 13 warnings; `cargo test --lib` passed with 15 warnings.
   - Impact: Warnings reduce signal in CI.
   - Action: clean owned warnings and explicitly allow third-party macro warnings if necessary.
   - Classification: 1.0 should-fix.
