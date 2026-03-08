# Remaining Issues — v0.6.0 Audit

Issues identified during deep audit that were deferred as pragmatic/lower-priority.

## P1 — Should Fix Soon

| # | Area | Issue | Notes |
|---|------|-------|-------|
| 1 | Auth | Refresh token stored in localStorage | Should use Tauri secure store or OS keychain for production |
| 2 | Auth | `fetchEntitlements()` has no dedup guard | Rapid calls can overwrite each other with stale data |
| 3 | Rust | `thread::sleep` in `set_window_size` blocks Tokio | Waiting for macOS window animation; no clean async alt |
| 4 | Rust | `set_window_size` fullscreen toggle + zoom unsafe blocks | Could cause brief UI freeze on resize |

## P2 — Code Quality

| # | Area | Issue | Notes |
|---|------|-------|-------|
| 5 | Types | `any[]` for preloadedTracks in LibraryPanel | Need RawTrack interface matching Rust struct |
| 6 | Types | `(a as any)[col]` in sort comparisons | Need typed column accessor |
| 7 | Types | `catch (e: any)` in 10+ catch blocks | Could use `unknown` + type guard |
| 8 | Config | CSP is `null` in tauri.conf.json | Consider adding basic `default-src 'self'` policy |
| 9 | CSS | Accessibility: low-contrast text (<0.40 opacity) | Several `rgba(255,255,255,0.28)` and similar values |
| 10 | CSS | Missing `:focus-visible` on track rows, toast | Interactive elements need keyboard focus indicators |
| 11 | Rust | 20 compiler warnings (unused vars/fns) | Run `cargo fix --lib -p Cadence` |

## P3 — Minor / Nice-to-Have

| # | Area | Issue | Notes |
|---|------|-------|-------|
| 12 | Rust | Static mutex poisoning could panic | Use `lock().unwrap_or_else(|e| e.into_inner())` pattern |
| 13 | Rust | Hardcoded system command paths (`ioreg`, `scutil`) | Only matters on non-standard macOS installs |
| 14 | Rust | `.expect()` on window/tray setup | Could return Err instead of panicking |
| 15 | Frontend | Module-level `_splashSoundPlayed` persists across remounts | Intentional but fragile |
| 16 | Frontend | OrganizePanel fake progress bar | Pragmatic UX — backend is single-invoke |
| 17 | CSS | Splash `background-position` shimmer animation | Could use `transform: translateX()` for perf |
| 18 | CSS | Inconsistent green accent (#4ade80 vs #28c840) | Standardize success color |
