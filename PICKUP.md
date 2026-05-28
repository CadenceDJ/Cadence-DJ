# Cadence — Session Pickup

> **NOT EXECUTION TRUTH.** Canonical execution lives in `plans/CADENCE-CURRENT-EXECUTION.md` and repo HEAD. This file is a session-resume hint only.

**Resume keyword:** `cadence-0.9.10-shipped-2026-05-27`
**Authoritative for execution:** `plans/CADENCE-CURRENT-EXECUTION.md` + repo HEAD `9a84dda`.
**Read first after restart:** `plans/CADENCE-CURRENT-EXECUTION.md`, then this file's "Current State" section.

## Current State

Cadence **0.9.10 is live** as of 2026-05-27 ~22:44 ET. Hotfix on top of 0.9.9 for a residual window-sizing case: 0.9.9's first-launch fix correctly sized fresh installs but didn't help users whose `tauri-plugin-window-state` had a saved frame wider than the current screen. A friend's 14" MBP screenshot showed the window still extending past the right edge of the display.

**Root cause**: 0.9.9's "restored" branch used `[NSWindow constrainFrameRect:toScreen:]` — Apple's clamp guarantees title-bar accessibility, NOT size containment. An oversized saved frame stayed oversized.

**0.9.10 fix** (`src-tauri/src/lib.rs::show_window_gentle`): every launch now checks `current.width > visible.width || current.height > visible.height` and force-resizes to `visibleFrame - 24` recentered if so. Apple's `constrainFrameRect` still runs for position-only clamps. Added diagnostic `eprintln!` of visible + current rects so any future bug report has rect numbers to diff. Build also went through cleanly this time — `APPLE_SIGNING_IDENTITY` was exported before `npm run tauri build` so Tauri signed inline (no manual `codesign` + `hdiutil` rebuild step).

**Notarized DMG live at** `https://foyuc0p7qi2dj5po.public.blob.vercel-storage.com/Cadence_0.9.10_universal.dmg` (22.7 MB, universal arm64 + x86_64, Gatekeeper "accepted, source=Notarized Developer ID", Apple submission `4f749e76-9835-4d34-ba6c-da72af88f294`). Website auto-flipped: `/api/version.json` returns `0.9.10`, `/api/download` 302s to the new DMG. Old 0.9.9 DMG deleted from Blob.

**0.9.9 also live as of 2026-05-26** but no longer the latest — Apple submission `5812a1d0-10ac-4c94-84f4-711f0ac194d5` for archeology.

**Build sequence used:**
1. `set -a; source ~/Projects/Cadence/Website/Live/.env.production; set +a` (ENTITLEMENT_SECRET).
2. `export RB_KEY=402fd482c38817c35ffa8ffb8c7d93143b749e7d315df7a81732a1ff43608497` (public rekordbox 6 SQLCipher key; also the debug-build fallback at `src-tauri/src/lib.rs:5072`).
3. `npm run tauri -- build --target universal-apple-darwin` — 4m16s compile to `src-tauri/target/universal-apple-darwin/release/bundle/macos/Cadence.app`.
4. Tauri did NOT sign the binary (no `APPLE_SIGNING_IDENTITY` env set during the build). Manual sign + repackage:
   ```
   codesign --deep --force --options runtime --timestamp \
     --entitlements src-tauri/Cadence.entitlements \
     --sign "Developer ID Application: Nadim Ukani (9LAATNN9NA)" Cadence.app
   # then hdiutil-staged DMG with Applications symlink, codesign DMG envelope
   ```
   For next ship, set `APPLE_SIGNING_IDENTITY="Developer ID Application: Nadim Ukani (9LAATNN9NA)"` alongside the build to skip the manual step.
5. `xcrun notarytool submit --keychain-profile cadence --wait` (~6 min, Accepted).
6. `xcrun stapler staple` + `spctl --assess --type install -v` (Notarized Developer ID).
7. `curl -X PUT https://blob.vercel-storage.com/Cadence_0.9.9_universal.dmg` with `cadence_builds_READ_WRITE_TOKEN` from `Projects/Cadence/Website/Live/.env.local`.

**Pre-push audit findings** (independent correctness + security + clean-state pass): 1 blocker (CSP `data:` regression broke FeedbackPanel screenshot thumbnails — fixed in `7db91f4`), 3 fixed risks (partial-snapshot in restore, 1200×800 first-launch heuristic false positive, loadLibrary cancel-token stale closure), 7 bounded follow-ups (crash-log rotation + permissions + path-sanitization, schema-version sync + downgrade warning, TOCTOU in restore, `from_db_error` substring tightening, focus-border ride-along revert — all fixed in `3f36fb0`). Two deliberately deferred: CSRF reject UX during link (touches 11 callsites of linkResolve signature; not bounded), and a single third-green design decision (kept all three with documented rationale at AppShell.css :root).

The full plan + per-slice rationale + end-to-end smoke walkthrough is at `/Users/nadim/.claude/plans/effervescent-crunching-pelican.md`.

**What 0.9.9 covers (24 bounded slices, 23 commits):**

- **Window sizing (`show_window_gentle`)** — replaced `NSWindow.zoom_:` toggle with `constrainFrameRect:toScreen:` + first-launch `visibleFrame` clamp. Multi-display correct via `[ns_win screen]` with `mainScreen` fallback. Also re-clamps on `WindowEvent::Moved` + `ScaleFactorChanged` (display hot-unplug, scale change).
- **Typed error envelope** — new `src-tauri/src/core/error.rs` with `CadenceError` enum (Validation, NotFound, RekordboxLocked, Io, Internal, Panicked). `impl From<CadenceError> for String` enables gradual migration from the legacy `Result<_, String>` surface.
- **Process panic hook** — installed in `run()`; writes crash log to `~/Library/Application Support/Cadence/crash-<ISO>.log` with thread, location, version, payload, then chains to default. No more silently-aborted command threads + hanging IPC promises.
- **Versioned DB migrations** — `apply_migrations()` ladder via `PRAGMA user_version` replaces the four `.ok()`-swallowed `ALTER TABLE` calls in `core/db.rs`. Idempotent for legacy 0.9.8 dbs already at v1 schema.
- **Pre-restore snapshot** — `restore_rekordbox_backup_inner` writes timestamped `pre-restore-<ISO>` of live master.db + networkAnalyze6.db before overwrite; aborts if snapshot fails. Surfaces `pre_restore_dir` in receipt.
- **`NSMusicFolderUsageDescription`** — added to `Info.plist` with branded copy ("safety checks before any write"). Fixes the generic system prompt that was undermining the b90ab5a TCC story.
- **`set_library_paths` validation** — routes the two custom paths through existing `validate_file_path` (used by 9 other commands).
- **Result wrapping** — `get_library_paths` + `get_top_tracks` now return `Result<_, String>` so the frontend can distinguish "library empty" from "library unreadable / unconfigured."
- **OAuth CSRF parity** — DEV bypass at `authClient.ts:192-204` removed. CSRF state moved sessionStorage → localStorage with 5-min TTL via new `src/auth/csrfState.ts`. Deep-link relaunch no longer fails state-mismatch.
- **Silent-catch sweep** — 14 state-affecting `.catch(() => {})` sites converted to typed toasts (LibraryPanel tag/note writes, SettingsPanel persistence) or dev-console logs (HealthPanel cache clears, AppShell filter, BatchEnrich cancel). 21 best-effort UI sites stay silent.
- **Responsive breakpoints** — every panel @media bumped 1400/1800 → 1200/1600 across 14 CSS files. Sidebar default 250 → 220. At 14" MBP default scaling (1512×982 logical), content area is now 1292pt — crosses the new 1200pt threshold so dashboards finally render in their medium-tier layout.
- **Display-zoom FOUC** — pre-paint zoom now lives at top of `src/main.tsx` (CSP-safe; previous inline-script approach violated `script-src 'self'`).
- **Traffic-light drag-region** — Splash + Onboarding both carve 80pt out of top-left so traffic-light clicks aren't competed for.
- **Toast cap + dedup** — visible stack capped at 3 (overflow → history bell), 2-second same-message dedup. Network hiccup mid-batch no longer pins 20+ toasts.
- **HealthPanel theme tokens** — 33 raw `color: rgba(255,255,255,X)` sites routed through `--text-{1..4,muted}` so they flip with light mode. Other ~150 white-rgba uses are surface/border/shadow decoration (white-on-dark correct in both themes); they stay literal.
- **Onboarding `cadence_fs_primed`** — sessionStorage → localStorage (TCC grants persist; the "already primed" flag should too).
- **WCAG `--text-muted`** — lifted dark 0.25 → 0.45 and light 0.25 → 0.55 to clear AA 4.5:1 on both bg-base values.
- **Sidebar resize a11y** — `role="separator"`, `tabIndex=0`, arrow keys ±10pt, Home/End snap to 180/400. Pink focus ring reuses the existing hover bar.
- **`data-selectable`** — applied to toast bodies + version string. The five opt-in selectors at `AppShell.css:148,151,485`/`LibraryPanel.css:672`/`HealthPanel.css:2878` previously had zero callsites.
- **Panel max-width tokens** — `--panel-max-w-{base,md,lg}` added at `AppShell.css` :root; BackupsPanel migrated as reference. The other 13 panels migrate opportunistically when touched.
- **CSP cleanup** — `data:` URIs dropped from img-src, media-src, font-src (zero actual data-URI usage; pixel-tracking / exfil channel).
- **LibraryPanel lifecycle** — `loadLibrary` cancellation token, 30s waveform timeout tracked + cleared on track change, `audio` error listener `{once: true}`.
- **AppShell DEV smoke timer** cleared in effect cleanup (HMR safety).
- **Bundled nits** — `SettingsPanel.handleReset` try/catch, `LibraryPanel` `maxZoom` useMemo reads `deck` directly (no stale-ref), `set_quality_threshold` invalidates `analysis_meta` via new `invalidate_analysis_freshness()`.

## Repo

- Branch: `main` · HEAD `7db91f4` · **34 commits ahead of `origin/main`** · NOT pushed
- Version string: still `0.9.8` across all version files. Bump deferred until tag-time.
- Working tree (uncommitted; pre-existing from prior sessions — **NOT touched by this work**):
  - ` M package-lock.json` (from npm install during the 14" MBP investigation; harmless)
  - ` D website-animated`
  - `?? .codex/`, `?? plans/archive/audit-2026-04-25-claude-full-review.zip`, `?? plans/archive/audit-2026-04-25-full-a-z.zip`, `?? plans/audit-2026-04-25-full-a-z/Archive.zip`, `?? scripts/rb-boost.sh`
- Gates green at HEAD:
  - `cargo test --lib` — **130 passed**, 0 failed, 3 ignored (vs 114 at 0.9.8 baseline; +16 new from `core/error.rs`, `core/db.rs` migration framework, `core/backup_commands.rs` pre-restore, `core/config.rs` validator)
  - `cargo check --lib` — 29 warnings (all pre-existing `objc` FFI macro `cfg(cargo-clippy)` + `core/credentials.rs:118` `unused_mut`)
  - `npx tsc --noEmit` — clean
  - `npx vitest run` — **216 passed**, 0 failed
  - `npm run build` — clean (existing chunk-size warning only)

## Commits This Session

The 0.9.9 work shipped as **34 single-concern commits** between `a76f461` and `7db91f4`. For the full ordered list, run `git log --oneline a76f461..HEAD` — the table below names the original 24-slice work; the remaining 10 commits are docs/audit follow-ups not numbered as slices:

| SHA | Slice | Summary |
|-----|-------|---------|
| `0e96a25` | 23 | fix(window): re-clamp on Moved + ScaleFactorChanged events |
| `ed20b0f` | 22 | fix(nits): bundled cleanups for 0.9.9 |
| `cca839c` | 20 | fix(library): lifecycle hygiene for listener / timeout / unmount |
| `5dc553d` | 19 | fix(csp): drop data: URI permissions; move pre-paint zoom into main.tsx |
| `55100a3` | 18 | refactor(theme): introduce --panel-max-w-{base,md,lg} tokens |
| `8d64bf6` | 17 | fix(a11y): make toast bodies + version string selectable for copy |
| `6febe50` | 16 | fix(a11y): keyboard-accessible sidebar resize handle |
| `7e7a8d6` | 15 | fix(theme): raise --text-muted alpha to clear WCAG AA in both themes |
| `b249766` | 14 | fix(onboarding): persist filesystem-primed flag across app restarts |
| `ef77096` | 13 | fix(theme): route HealthPanel text colors through theme tokens |
| `1a338a9` | 12 | fix(toast): cap visible stack + dedup identical messages |
| `2467b6a` | 11 | fix(ui): carve macOS traffic-light area out of drag regions |
| `1d347d3` | 10 | fix(boot): apply display-size zoom before React mounts to eliminate FOUC |
| `56e0218` | 9  | fix(ui): fire panel responsive breakpoints on 14" MBP at default scaling |
| `6b69740` | 8  | fix(ui): surface or log IPC failures previously swallowed by .catch(()=>{}) |
| `db132f9` | 7  | fix(auth): enforce OAuth state check in dev + persist across relaunch |
| `983f796` | 6  | fix(ipc): wrap get_library_paths + get_top_tracks in Result envelope |
| `963cafd` | 5  | fix(lib): validate set_library_paths against allowed directories |
| `c482c43` | 4  | fix(backups): write pre-restore snapshot before rekordbox restore |
| `7a40aff` | 3  | fix(permissions): add NSMusicFolderUsageDescription with branded copy |
| `895d20c` | 2  | feat(db): versioned migration framework via PRAGMA user_version |
| `d41abe1` | 1  | feat(core): typed error envelope + process-wide panic hook |
| `8003f4b` | 0  | fix(window): replace zoom_() toggle with constrainFrameRect-based clamp |

Net diff vs `a76f461` at HEAD `9cc03fc`: **+1,977 / -489 across 50 files** (38 commits including version bump). For the post-tag commits (`9cc03fc` bump, `7db91f4` audit fixes, `269d41a` greens doc + lie-fix, `3f36fb0` bounded follow-ups, `1bfb925` panel max-width, `f9cc62f` status-token sweep, etc.), run `git log --oneline a76f461..HEAD`.

## Open Blockers Before Tag

**None — 0.9.9 shipped.** Notarized DMG accepted + stapled + uploaded; website auto-flipped. Manual E2E smoke checklist at `plans/smoke-0.9.9.md` is now a post-ship sanity check rather than a gate, but worth running on a friend's actual 14" MBP to catch anything tests/build wouldn't.

## Polish-Tier Follow-Ups (post-0.9.9, not blocking)

These were called out and deliberately deferred from the 0.9.9 scope:

- **Status color tokens (Slice 14b)** — inline `style={…}` literals (`#4ade80`/`#D85C74`) across Onboarding need a className-based migration to consume the new `--status-ok-rgb`/`--status-bad-rgb` tokens. Onboarding's heavy use of inline styles makes this non-trivial.
- **Panel max-width migration (Slice 18b)** — 13 panel CSS files still use literal `max-width: 1100px/1300px/1500px`; tokens are defined but only `BackupsPanel.css` migrated as reference. Opportunistic when each panel is next touched.
- **Onboarding selectable body copy** — `data-selectable` is now applied to toast bodies + version; body copy + kbd hints in Onboarding remain non-selectable.

## "Do Not Regress" From This Work

- `show_window_gentle` MUST NOT regress to `zoom_()`. The `constrainFrameRect` + `visibleFrame` + first-launch detection is the design.
- `panic::set_hook` lives in `run()` and writes to `~/Library/Application Support/Cadence/crash-<ISO>.log`. Don't replace with `panic!("…")` swallowers.
- `core::error::CadenceError` is the typed envelope. New commands should return `Result<_, CadenceError>` not `Result<_, String>` going forward.
- `PRAGMA user_version` is the migration ladder. Every future schema change appends to the `migrations: &[(i64, MigrationFn)]` list in `core/db.rs::apply_migrations` and bumps `CURRENT_SCHEMA_VERSION`.
- Pre-restore snapshot is part of `restore_rekordbox_backup_inner`; don't bypass.
- OAuth CSRF state-mismatch is enforced in dev. Don't reintroduce the `if (import.meta.env.DEV) { console.warn("…") } else { reject }` bypass.

## How to Resume

```
Cadence DJ.
Read plans/CADENCE-CURRENT-EXECUTION.md and PICKUP.md.
0.9.10 shipped 2026-05-27 (window-size hard-cap hotfix for 0.9.9 cohort).
```
