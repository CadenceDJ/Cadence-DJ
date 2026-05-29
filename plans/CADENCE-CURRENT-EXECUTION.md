# Cadence — Current Execution (read-first)

> **Authoritative as of 2026-05-29 (0.9.9 refreshed; later numbering superseded).** Compact, fast-load. Branch off here, not from `current-plan.md` (archived) or `PICKUP.md` (low-trust).

## Repo

- **HEAD:** 0.9.9 shipped on `main`; 2026-05-29 same-version refresh fixes the residual compact-window launch issue, stale onboarding state after uninstall, launch preload RAM spike, and Sync Conflicts chip overlap.
- **Branch:** `main` · `origin/main` pushed · `v0.9.9` remains the original shipped release tag unless product explicitly asks to move it. Superseded `v0.9.10` tag deleted locally and from origin.
- **Version:** `0.9.9` across `VERSION`, `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, and `src/changelog.ts`.
- **Distribution:** `https://foyuc0p7qi2dj5po.public.blob.vercel-storage.com/Cadence_0.9.9_universal.dmg` (22,729,914 bytes, SHA-256 `4bac58f8ea02b3e5d934fca6ac334972d01521ae682207beca9bf4a31267696b`, universal arm64 + x86_64, signed, notarized, stapled, Gatekeeper `accepted`, Apple submission `8d2c4ec9-05cc-444f-b8ec-a2dc6072c3f1`). `/api/version.json` reports `0.9.9`; `/api/download` redirects to this DMG with `X-Cadence-Version: 0.9.9`. Superseded `0.9.10`, accidental random-suffixed `0.9.9` Blob objects, and the near-fullscreen 0.9.9 refresh artifact deleted/superseded.
- **Working tree:** intentional pre-existing modifications not part of release remain `D website-animated`, `?? .codex/`, `?? plans/archive/audit-2026-04-25-*.zip`, `?? plans/audit-2026-04-25-full-a-z/Archive.zip`, `?? scripts/rb-boost.sh`. Do not bundle those into the release commit.

## Verification truth (0.9.9 refreshed build)

- `npx tsc --noEmit` — clean
- `npx vitest run` — **216 passed**, 0 failed
- `cd src-tauri && cargo check --lib` — passed with pre-existing objc macro warnings + `core/credentials.rs` `unused_mut`
- `npm run build` — clean, existing chunk-size warning only
- `npm run desktop:build -- --target universal-apple-darwin` — built and signed `Cadence_0.9.9_universal.dmg`
- `xcrun notarytool submit /private/tmp/Cadence_0.9.9_universal_appsize.dmg --keychain-profile cadence --no-s3-acceleration --wait --timeout 30m --verbose` — accepted, submission `8d2c4ec9-05cc-444f-b8ec-a2dc6072c3f1`; earlier app-sized submissions `5aacbd22-b51e-4b9d-a97f-1e2ea494be72` and `5543cf2c-af54-4961-add1-0c5a44f373db` failed during upload transport
- `xcrun stapler staple` + `xcrun stapler validate` — stapled and validated
- `spctl -a -vv -t open --context context:primary-signature` — local and downloaded DMGs accepted, `source=Notarized Developer ID`
- Published DMG download — 22,729,914 bytes, SHA-256 `4bac58f8ea02b3e5d934fca6ac334972d01521ae682207beca9bf4a31267696b`
- `/api/download` — redirects to the same `Cadence_0.9.9_universal.dmg` URL with `X-Cadence-Version: 0.9.9`
- `npm run runtime:audit` — passed, 14 captures / 8 expected dev-only logs
- `git diff --check` — clean
- Static grid-template hazard greps — clean for fixed-min `fr` patterns
- `/private/tmp/cadence-layout-audit.mjs` at `1100x982` — passes Splash, Onboarding, Library All/Recent, Music Stores, Library Health, Missing Files, Duplicates, Low Quality, Missing Tags, Stale Tracks, Sync Conflicts, Organize Files, Set Builder, Practice, USB Export, Library Sync, Community, Account, Backups, Feedback, Settings, and Library Insights

## 0.9.9 status — SHIPPED 2026-05-28, REFRESHED 2026-05-29

The old `0.9.9` artifact was not downloaded, so the layout/window-hard-cap candidate was shipped as `0.9.9`. The changelog top entry is a single `0.9.9` entry that folds in the whole-app reflow fix and every-launch stale-size suppression. Per-slice file:line evidence for the original 0.9.9 work remains in `PICKUP.md` and full rationale at `/Users/nadim/.claude/plans/effervescent-crunching-pelican.md`.

The 2026-05-29 same-version refresh keeps `0.9.9` but replaces the public DMG to normalize first launch, default-sized, zoomed, display-sized, and retina-half restored windows to a centered 1200x800 app-sized frame capped to the current screen visible frame with a 24pt margin. The window-state plugin now restores position only, not stale size/maximized/fullscreen/visibility state. Onboarding state now requires a native marker or native app-state evidence, launch preload is deduped, rekordbox cache fill is serialized, and Sync Conflicts value chips truncate instead of overlapping rows.

**Headline groups:**

- **Trust / safety:** `show_window_gentle` rewrite (centered 1200x800 launch normalization capped to visibleFrame with 24pt margin, position-only restore, multi-display, re-clamp on Moved/ScaleFactorChanged); native onboarding marker/stale WKWebView localStorage cleanup; process panic hook with crash-log; `restore_rekordbox_backup_inner` pre-restore snapshot; OAuth CSRF dev-bypass removed + persistent TTL store.
- **Architectural primitives:** `core/error.rs::CadenceError` typed envelope; `core/db.rs::apply_migrations` PRAGMA user_version ladder; `core/backup_commands.rs::snapshot_rb_for_restore` extracted helper; `src/auth/csrfState.ts` storage wrapper; `--panel-max-w-{base,md,lg}` tokens at AppShell.css :root.
- **14" MBP visibility:** all panel @media breakpoints lowered 1400/1800 → 1200/1600; default sidebar 250 → 220; traffic-light carve-out on Splash + Onboarding drag regions; pre-paint display-zoom in main.tsx eliminates FOUC; stale restored window sizes are ignored at launch and normalized to a centered app-sized frame capped to the visible display; AppShell/sidebar/topbar, Splash, Onboarding, `src/health-next`, and every panel/nav surface now carry defensive `min-width: 0` / shrink-safe grid guards where nowrap/fixed-min content could otherwise push past the viewport.
- **Data correctness:** 14 state-affecting `.catch(() => {})` IPC swallows converted (LibraryPanel tag/notes, SettingsPanel persistence, HealthPanel cache clears as console.warn, AppShell filter, BatchEnrich cancel); `set_library_paths` validated; `get_library_paths` + `get_top_tracks` in Result<_, String>; `set_quality_threshold` invalidates analysis_meta via new `invalidate_analysis_freshness`; Onboarding `cadence_fs_primed` sessionStorage → localStorage; launch-time rekordbox data cache fill serialized so parallel preloads do not parse `master.db` multiple times.
- **Polish:** HealthPanel 33 raw text-color rgba → tokens (`--text-{1..4,muted}`); `--text-muted` lifted to WCAG AA; sidebar resize handle keyboard-accessible (role=separator, arrow keys, Home/End); toast cap-3 + 2s dedup; `data-selectable` applied to toast bodies + version string; CSP `data:` URIs dropped.

**Deferred (polish-tier, post-tag):**
- Status color tokens (`#4ade80`/`#D85C74`) — Onboarding inline styles need className migration first.
- Panel max-width migration — tokens defined + BackupsPanel migrated as reference; 13 panels still use literal triplets, will migrate opportunistically when touched.
- Onboarding selectable body copy.

**Verification truth at older anchors** preserved below for archeology.

## Verification truth (HEAD `57e82fe`, 2026-04-25 — superseded by 7db91f4 above)

- `npx tsc --noEmit` — clean
- `npx vitest run` — **16 files / 212 tests passed** (`tests/authDeepLink.test.ts` adds 22 tests covering the deep-link parser + wrong-account mismatch decision matrix)
- `npm run runtime:audit` — **14/14 captures · 0 console errors · 0 page-errors · 8 dev-only warnings** (`import.meta.env.DEV`-gated `[auth]` + `[health]` informational logs; light + dark main-shell parity; `/tmp/cadence-claude-audit/observations.json`)
- `npm run build` — succeeds (chunk-size warning only, pre-existing)
- `npm audit --audit-level=moderate` — 0 vulnerabilities
- **Rust gates last re-run at `bf44bd8`** (preload-IPC `spawn_blocking` conversion). The 6 follow-on commits (`02138fe`, `c5d26c7`, `497af39`, `8bd7fc6`, `7aadeb1`, `57e82fe`) are TS / test / harness only — no Rust changed. At `bf44bd8`: `cargo check --lib` clean (13 pre-existing warnings: 12 `objc` FFI macro `cfg(cargo-clippy)` notes + 1 `unused_mut` in `core/credentials.rs:118`); `cargo test --lib` **87 passed · 0 failed · 3 ignored**.

## Release posture

- **0.9.7 = LAST BETA.** Should-fix wave **closed** through `57e82fe`. **All A2 audit gates closed end-to-end** (A2.5 source-chip · A2.6 visual fidelity · A2.7 cold-start · A2.8 onboarding state-machine · A2.9 hardcoded triage · A2.10 light theme · A2.11 click-path · A2.12 auth deep-link harness). Closeout-wave additions since the prior refresh: 3 startup/preload IPCs converted to `spawn_blocking`, onboarding `autoCheckUpdates` persistence bug fixed, two onboarding copy gaps tightened, HealthDrilldown null-guarded against malformed IPC responses, harness fixtures added for 9 IPCs, deep-link parser + wrong-account mismatch decision unit-tested, A1 diagnostic logs removed. Only notarized-RC validation blockers remain (see below). No further audit sweeps planned — remaining pre-RC work is plumbing-only validation on a signed/notarized binary.
- **1.0 = FULL RELEASE.** Ships after Phases D (rewrites) + E (premium polish + token sweep) + F (perf + cold-start) + G (E2E + CI) + H (final audit) + I (release mechanics).
- **Realistic 1.0 calendar:** 6–9 working weeks from 2026-04-25. See `plans/audit-2026-04-25-pre-release/06-AUDIT-EXECUTION-PLAN.md`.

## Phase C status — 12/12 CLOSED

All twelve confirmed 0.9.7 blockers from the audit-2026-04-25-pre-release Phase C list are resolved at HEAD. C-1, C-3+C-14 cluster, C-5, C-9, C-10, C-11, C-12, C-13 patched; C-4, C-6, C-7, C-8 verified-no-fix-needed against HEAD (all four were audit false-positives — line citations referred to non-IPC lines). Per-row evidence lives in commit messages between `cd62abb` and `b78a0de` and in `plans/audit-2026-04-25-pre-release/evidence/A2-*.md`. Cloud canon Option A shipped: R2 / upload surface fully closed (`grep -nR "r2.cloudflarestorage|upload_file_to_url|prepare_cloud_backup|cloudBackup" src/ src-tauri/src/` returns zero matches; `src/lib/cloudBackup.ts` deleted).

## A2 closeout — all gates closed

- **A2.5 source-chip primitive verification — CLOSED.** Foundation `chip-source` contract verified stable; surfaced 5 hardcoded source-identity color sites across `OrganizePanel.css`, `SyncPanel.css`, `BackupsTimeline.css`, `BackupsCleanupModal.css`; all migrated to `--accent-orange/cyan/orchid` tokens (`a671ffb`). Parallel `SourceChip` consolidation (R-11) split out as 1.0/1.1 follow-up — see deferred list.
- **A2.6 visual-fidelity classification — CLOSED for current runtime surfaces.** Onboarding permissions-screen 16-tile floating-bars-logo collage identified as first-impression weakness; replaced with three large soft glass orbs (warm orange / cool purple→cyan / tertiary pink) using token gradients with light-theme overrides + restructured drift keyframes (`58d9a8e`).
- **A2.7 cold-start audit — CLOSED.** Boot path inspected end-to-end (static pre-splash in `index.html`, `_hasBooted` module guard, MIN/MAX splash bounds, `Promise.allSettled` parallel preload, `show_window_gentle` 150 ms post-mount, DEV-gated `trackLaunch` + `checkBetaGate`). Three sync preload IPCs (`detect_libraries`, `list_library_playlists`, `get_all_track_notes`) converted to `async fn` + `spawn_blocking` (`bf44bd8`) — consistent with the `b78a0de list_library_tracks` precedent.
- **A2.8 onboarding state-machine — CLOSED.** 9-step flow verified end-to-end at runtime (Step 2 sign-in gate `disabled: true`, Step 3 library-required gate `disabled: true`, Step 8 Open Cadence `disabled: false`). Three bounded fixes shipped: `autoCheckUpdates` persistence merge prevents silent toggle drop (`02138fe`); Display Size subtitle copy + PermissionsGate "Library Paths" wayfinding tightened (`c5d26c7`).
- **A2.9 hardcoded triage — CLOSED.** Per-site classification across 3,706 color literals + 98 sub-12px font sites. AppShell.css 18 sub-12px sites all `/* intentional */`; HealthPanel sub-12px reclassified at `f410cb8`; remaining ~14 uncommented sub-12px sites verified intentional micro-typography matching the established design-system 11px floor. 216 brand-color hardcodes → R-8 1.0 token migration. Zero release-visible legibility issues found.
- **A2.10 light-theme decision — CLOSED. Option A: light theme officially ships in 0.9.7.** Three bounded commits: runtime-audit harness extended 9 → 14 captures (added 5 main-shell light-mode siblings + locked dark explicitly + seeded `theme: "auto"` in shim so App.tsx's strict equality respects Playwright's colorScheme) (`4272076`); Onboarding light-mode body/footer text contrast 0.45/0.6 → 0.65/0.75 alpha (WCAG AA pass), Backups Reveal light-theme color 0.30 → 0.55 alpha (WCAG AA pass), removed in-product "Light theme may have minor visual inconsistencies" admission from Settings (`8da036d`); HealthPanel sub-12px badge legibility classified per-site — single 10px → 11px design-system-floor consistency bump on `.hp-quality-coach-histo-seg-count`, 12 other sites verified intentional compact-badge patterns and left as-is (`f410cb8`).
- **A2.11 click-path audit — CLOSED.** 57-path Playwright sweep across 9 onboarding steps + 12 nav items + 4 Health drilldowns + Backups + Sync + Organize + Practice + Community surfaced one real bug: HealthDrilldown crashed via `tracks.forEach` when an IPC response was null. Fixed via `Array.isArray(result) ? result : []` defensive guard + `r?.folder_groups ?? []` / `r?.tracks ?? []` on the missing-files-with-groups path (`497af39`). Re-verify confirmed 0 errors / 0 page-errors across all 4 drilldowns post-fix. 9 missing harness IPC fixtures added in follow-up (`8bd7fc6`) so future click-path drivers exercise drilldowns / Settings / Stores meaningfully without unhandled-IPC noise.
- **A2.12 auth deep-link harness — CLOSED.** Pure deep-link parser (`parseAuthCallback`) and wrong-account mismatch decision (`isWrongAccountMismatch`) extracted into `src/auth/deepLinkParse.ts`; `tests/authDeepLink.test.ts` covers the URL classification matrix (ignored / error / code / legacy / no-payload) plus the full `(linkInFlight, callbackUserId, expectedUserId)` mismatch matrix (22 tests added) (`7aadeb1`). Three production `console.warn("[A1-DIAG] ...")` sites removed now that the guard logic is unit-verified (`57e82fe`). handleDeepLink runtime behavior preserved verbatim (inline `linkInFlight && !profile?.id` clause keeps the original "treat missing as mismatch during link" defense). **A1 logic risk closed; A1 plumbing risk (macOS Apple-Event delivery, `tauri_plugin_deep_link::on_open_url`, single_instance focus, real OAuth round-trip) still gated on notarized RC validation.**

## Closeout wave — 30 commits

Authoritative commit slice (newest first; each is single-concern, verification-gated):

| SHA | Concern | Note |
|-----|---------|------|
| `57e82fe` | chore(auth): remove A1 diagnostic logs after unit-test coverage | 3× `[A1-DIAG] console.warn` sites removed in `authClient.ts`; production console silent on auth success path |
| `7aadeb1` | test(auth): cover deep-link mismatch logic | New `src/auth/deepLinkParse.ts` (pure helpers) + `tests/authDeepLink.test.ts` (+22 tests); A1 logic risk closed |
| `8bd7fc6` | chore(qa): add missing runtime audit IPC fixtures | 9 fixtures added to mock-tauri shim (Health drilldowns, Settings, Stores) for click-path coverage |
| `497af39` | fix(health): null-guard drilldown IPC responses | `HealthDrilldown` no longer crashes into ErrorBoundary on null IPC; defensive `Array.isArray` guard |
| `c5d26c7` | fix(onboarding): tighten Display Size and Library Paths copy | Two 1-line copy fixes — Display Size subtitle honesty + PermissionsGate "Library Paths" wayfinding |
| `02138fe` | fix(onboarding): preserve auto-update preference across handoff | `cadence_prefs` merge instead of overwrite on onboarding completion; closes silent `autoCheckUpdates` drop |
| `bf44bd8` | fix(startup): run preload IPCs off blocking pool | `detect_libraries` / `list_library_playlists` / `get_all_track_notes` → `async fn` + `spawn_blocking` |
| `0b1a687` | chore(plans): refresh current execution after A2.10 | Prior refresh (now superseded by this commit) |
| `f410cb8` | fix(health): classify compact badge legibility | One 10→11px bump; 12 sub-12px badge sites verified intentional compact pattern |
| `8da036d` | fix(theme): polish light-mode release surfaces | Onboarding text alpha 0.45/0.6 → 0.65/0.75; Backups Reveal alpha 0.30 → 0.55; Settings "Known Issues" admission removed |
| `4272076` | chore(qa): capture light and dark runtime surfaces | runtime:audit 9 → 14 captures; light/dark parity; theme: "auto" shim seeding |
| `58d9a8e` | fix(onboarding): replace decorative pills with premium glass orbs | V-1 first-impression rebuild; token gradients; light-theme overrides; new drift keyframes |
| `a671ffb` | fix(ui): replace source color hardcodes with tokens | 5 sites across Organize/Sync/Backups CSS → `--accent-orange/cyan/orchid` |
| `3b2bede` | chore(plans): refresh current execution after closeout wave | Prior refresh (now superseded by this commit) |
| `b78a0de` | fix(library): run library track load off blocking pool | `list_library_tracks` → `async fn` + `spawn_blocking`, codebase consistency |
| `92d2244` | fix(practice): frame Practice as preview | Honest beta copy |
| `63e71c8` | fix(organize): align File Consolidator naming | Cross-surface name parity |
| `d67f3b0` | chore(qa): force onboarding in runtime audit harness | `cadence_force_onboarding` localStorage drive |
| `82010aa` | chore(repo): mark stale guidance and add plans index | `plans/README.md` source-of-truth index + banner-stamps |
| `326c70c` | chore(dev): gate analytics and version checks in dev | `import.meta.env.DEV` gating |
| `e7864b7` | chore(qa): complete Tauri event mock for runtime audit | Full event subscription mock |
| `da10f95` | chore(qa): add mocked runtime audit harness | Tauri-mocked Playwright scaffold |
| `d411cb9` | fix(activity): surface needs-review tasks in navigation | Nav dot + announced-IDs ref |
| `4cc11cb` | fix(health): improve score label legibility | 9px → 12px Score label |
| `2ae8341` | chore(cloud): close R2/Cadence-hosted upload surface for 0.9.7 | Deletes `cloudBackup.ts`, removes 3 IPCs from `generate_handler!`, drops R2 host whitelist |
| `cd62abb` | fix(trust): handle empty backups and stale cloud copy | Zero-library backup truth + Onboarding/Account copy |
| `247683a` | fix(organize): expose source identity and unclamp conflict rows | Source chip + variable conflict-row heights + error-aware Done hero |
| `db9494d` | docs(plans): add full A-Z audits — Codex + Claude review | Two audit folders committed |
| `8fdd491` | chore(deps): add @playwright/test for runtime audit harness | Dev-dep |
| `a5b3630` | chore(deps): postcss 8.5.8 → 8.5.10 audit-fix | Security audit-fix |

Plus `40af55d` (C-3+C-14 cluster) and earlier Phase C patches landed before this wave.

## Remaining 0.9.7 work — exact list

### True release-mechanic blockers (BLK on notarized RC, 5+ days)

- **A1** — wrong-account `cadence://` mismatch validation on a notarized/distributed RC build. **Logic risk is closed**: the wrong-account mismatch guard exists in `src/auth/authClient.ts` (code-exchange path + legacy-token path) and is unit-tested in `tests/authDeepLink.test.ts` (22 tests covering URL classification + full mismatch decision matrix). **Remaining A1 risk is plumbing-only**: macOS Apple-Event delivery of `cadence://` URLs to a notarized binary via `tauri_plugin_deep_link::on_open_url`; `tauri_plugin_single_instance` window-focus on second-launch during active sign-in; real OAuth round-trip from cadencedj.com → browser → app; `close_browser_auth_tab` under sandbox; window focus/unminimize on real signed-binary callback receipt; CSRF state survival across the browser round-trip.
- **4.2** — three-method auth retest (email · Apple · Google) on the distributed app path with screenshots/logs.
- *Partial escape valve shipped:* `7aadeb1` + `57e82fe` close A1 logic risk via unit tests; remaining surface is plumbing on a signed binary. *Full escape valve still possible:* (a) cut signed beta build now to validate; (b) Tauri integration-test deep-link harness (S-8 8.7) if the plugin exposes a test seam.

### Validation still needed before RC (not code; gates the RC build)

- **All A2 audit gates closed end-to-end** (A2.5–A2.12). No further audit sweeps planned for 0.9.7.
- **Notarized/distributed RC build validation** for A1 plumbing + 4.2 three-method auth retest is the only validation surface remaining.
- **HEAD truth re-verification of every Codex-audit "Critical" claim** before patching anything new. C-4, C-6, C-7, C-8 were all audit false-positives this session (line citations were mis-pointed at non-IPC lines). Apply the same skepticism to any future finding.

### Bounded fix-now candidates

**None open at HEAD `57e82fe`.** All A2 audit gates closed; every bounded fix surfaced during the audit cycle has shipped (preload IPCs off blocking pool, onboarding `autoCheckUpdates` persistence, onboarding copy tightening, HealthDrilldown null-guard, harness IPC fixtures, deep-link unit tests, A1 diagnostic log cleanup). Per the operating rule below, any new bounded finding from a future audit or RC validation cycle that meets bounded + low-risk + quality-improving gets pulled forward; otherwise nothing is currently waiting for a bounded patch.

### 1.0 / 1.1 deferred work (do NOT pull into 0.9.7)

- **Monolith splits:** R-1 HealthPanel split · R-2 LibraryPanel split · R-3 lib.rs decomposition (16 Utilities-cluster commands still in lib.rs).
- **Trust / state model:** R-5 #14 count-cache root cause · R-6 Sync Conflicts batch atomicity (likely downgrade per A2-1 + A2-4 evidence; needs final 5-line `publish_tags_to_serato_inner` quote) · R-7 Duplicates Remove unification.
- **Selection / virtualization primitives:** R-9 selection consolidation · R-10 virtualized-list primitive.
- **Cloud product shape (R-4):** Option A shipped for 0.9.7 (local-first + best-effort iCloud Drive mirror; no Cadence-hosted/R2 desktop surface). Option B (Cadence cloud product) is a 1.1 product decision, not a 1.0 patch.
- **Token / hardcode sweep (R-8):** full migration; DangerConfirmModal full migration (1 caller via composition only at HEAD — `BackupsCleanupModal.tsx:69` — `AccountPanel` still uses inline confirms).
- **R-11 SourceChip primitive consolidation** (NEW from A2.5) — migrate `OrganizePanel.tsx:128` and `SyncPanel.tsx:63` parallel `SourceChip` components to foundation `chip-source` primitive; remove `org-source-chip*` and `sync-source-badge*` CSS class systems; resolve long-vs-short label question as part of consolidation; ~0.5 day; lower-risk now that color identity is aligned via `a671ffb`.
- **Native macOS craft pass:** toolbar / traffic-lights / vibrancy / menu structure / per-screen design differentiation (CLAUDE.md: "Different screens should feel meaningfully different").
- **Code splitting + cold-start perf:** panel code-splitting (current build is one large bundle); lazy-load 1.58 MB + 1.84 MB wav assets.
- **Full Playwright / CI:** root Playwright config; E2E coverage; CI gates beyond local `runtime:audit`.
- **Major feature builds:** diagnostics export bundle (deferred per Commit 10 trade-off; only ship if scoped tight) · backup restore per-file progress (conditional on iCloud-large-snapshot territory) · backup create/restore cancellation (conditional on a designed rollback contract — atomic-class operations need rollback semantics before any code).

## Operating rule (added 2026-04-25)

**If a future audit finds a bounded quality issue, fix it now unless it is large/risky; do not bury it as "non-blocker" by default.**

- *Bounded* = ≤1–2 files, ≤0.5 day, no contract change beyond what existing callers already tolerate.
- *Low-risk* = no atomicity / rollback / migration concerns; gates pass clean; no new product decision required.
- *Improves 0.9.7 quality* = closes a trust gap, copy gap, legibility gap, surface-callable-but-unused gap, or harness blind spot.
- *Defer only if* = broad refactor / architectural / requires a product decision / requires a designed rollback contract / requires a token system that doesn't exist yet.

The Cadence product bar is Apple Design Award–level. "Not a release blocker" is not the same as "ignore." Apply the bar before deferring.

## Confirmed 1.0 rewrite watchlist (10 items)

R-1 HealthPanel split · R-2 LibraryPanel split · R-3 lib.rs decomposition · R-4 cloud canon final shape · R-5 #14 count cache root cause · R-6 Sync Conflicts batch atomicity (LIKELY DOWNGRADE per A2-1 + A2-4 evidence) · R-7 Duplicates Remove unification · R-8 DangerConfirmModal full migration (master-status "5 callers" claim was FALSE; reality is 1 caller) · R-9 Selection primitive consolidation · R-10 Virtualized-list primitive · R-11 SourceChip primitive consolidation (NEW from A2.5)

## Source-of-truth cascade (when sources disagree)

1. Repo HEAD code (truth-by-execution)
2. A2 evidence (`plans/audit-2026-04-25-pre-release/evidence/A2-*.md`)
3. Claude full review (`plans/audit-2026-04-25-claude-full-review/`) — broader review package
4. Codex full A-Z (`plans/audit-2026-04-25-full-a-z/`) — supporting evidence (several stale claims; verify against HEAD before acting)
5. Phase 1A / 1B evidence (`plans/AUDIT-PHASE-1A-EVIDENCE.md`, `1B-EVIDENCE.md`)
6. `plans/CADENCE-OPERATING-STANDARD.md` (operating discipline)
7. `plans/product-north-star.md` (vision)

## Files NOT to use as execution truth

- `PICKUP.md` — handoff-skill written; banner-stamped; tooling-required
- `.context/TRUTH.md` — redirect stub
- `.context/ISSUES.md` — redirect stub
- `.context/DECISIONS.md` — append-only history; banner-stamped
- `.context/VERIFY.md` — checklist starter; banner-stamped
- `plans/CADENCE-MASTER-STATUS.md` — supersession-noted; numerics drifted as of 2026-04-25
- `plans/archive/superseded-2026-04-25/current-plan.md` — archived; do not resurrect
- `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` — archived
- `~/.claude/projects/-Users-nadim/memory/session-*.md` — low-trust hint only
- Any global memory file — cross-project; not Cadence execution truth

## Whole-surface quality standard (read before any task)

Every audit / fix / coding task evaluates the WHOLE quality impact of the touched area: code correctness · architecture · hardcoded debt · UI / UX / layout · graphics · alignment · spacing · typography · copy · interaction · Activity truth · trust · performance · maintainability · patch-vs-rewrite judgment.

**Disciplined absorption:** fix-bounded-related-issues-now, record-broader-as-follow-up, stop-and-rewrite-if-structure-wrong, no-app-wide-sprawl. **Audit-evidence skepticism:** re-verify every blocker from HEAD before patching (C-4, C-6, C-7, C-8 were all false positives this wave).

Full standard: `plans/CADENCE-OPERATING-STANDARD.md` § "Whole-Surface Quality Standard (added 2026-04-25)".

## Active constraints

- **No-monolith rule:** if next change worsens HealthPanel / LibraryPanel / AppShell / lib.rs concern count, stop and propose bounded split first.
- **Hardcoded-as-structural rule:** every hardcode classification in A2.9 must say release-blocker / 0.9.7 / 1.0 / bounded-rewrite / token-migration / safe-defer with rationale. No "sweep later."
- **Activity 7-question contract** binding for all long-running commands (see `07-PREMIUM-STANDARDS-ADDENDUM.md`). The `b78a0de` library-load conversion is the latest application of this contract — non-blocking by construction, not by hope.
- **Visual fidelity** is part of release argument, not polish. Background-orb retina behavior gets explicit 0.9.7 / 1.0 / defer classification in A2.6 — do not skip the classification step.
- **No deletes / no archive moves without manifest** (see `plans/context-diet-2026-04-25/ARCHIVE-DELETE-PLAN.md`).
- **Phase B decision freeze:** cloud canon resolved for 0.9.7 (Option A shipped); light-theme decision resolved (Option A — light theme officially supported in 0.9.7, shipped via `4272076` + `8da036d` + `f410cb8`); A1 partial escape valve shipped (`7aadeb1` + `57e82fe` close logic risk via unit tests); only A1 plumbing-validation path on a signed/notarized binary remains.
- **Push:** never without user confirmation.
- **Git identity for Cadence:** `nadim@forcy.io` / `Nadim Ukani`. (The 0.9.8 and 0.9.9 waves both committed under this identity; the `hello@cadencedj.com` requirement that previously lived here was aspirational and not the actual de-facto. Re-aligned 2026-05-26 after clean-state audit.)
- **Bounded-finding rule** (above) is binding; do not bury bounded findings as "non-blocker" by default.

## Read-first protocol

1. Read this file (`CADENCE-CURRENT-EXECUTION.md`).
2. If working on audit: read only the relevant `plans/audit-2026-04-25-pre-release/` artifact for the active phase, and the matching surface review in `plans/audit-2026-04-25-claude-full-review/01-APP-SURFACE-BY-SURFACE-REVIEW.md` if it covers the same surface.
3. If working on patch: read only the relevant `evidence/A2-*.md` for the patch's source.
4. Use targeted grep / line-range Reads instead of loading 38 KB master-status.
5. Do NOT read `PICKUP.md`, `.context/*`, session-* memory files for execution truth.
6. For rewrite work: read `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` first, then specific evidence files.

## Next active step

**0.9.9 is shipped.** Next active steps:

1. Watch incoming feedback for any residual compact-window clipping, especially on 14" MBP factory defaults.
2. **Polish-tier follow-ups** still queued post-0.9.9 if they ever resurface:
   - CSRF reject UX during link (would change linkResolve signature across 11 callsites; not bounded; out of polish scope unless user reports the confusing "blocked" toast).
   - Two of three greens consolidation — `--green`, `--accent-green`, `--status-ok` all coexist with documented rationale at AppShell.css :root; consolidating would be a design call, not mechanical.
3. **1.0 architectural items** unchanged: T4 monolith splits (`HealthPanel.tsx`, `LibraryPanel.tsx`, `AppShell.tsx`, `lib.rs`); T7 test coverage uplift + CI gate + bundle splitting; T1-1 / T1-3 batch atomicity unifications.

**A2 audit gates** remain closed at this shipped build; the 0.9.9 layout pass did not regress them. A1 plumbing-validation on a notarized binary is still post-ship validation rather than pre-ship.

## Where Phase B decisions land

`plans/audit-2026-04-25-pre-release/B-DECISION-FREEZE.md` (to be created when Phase B begins). Cloud canon resolved (Option A); light-theme resolved (Option A); A1 partial escape valve shipped (logic verified via unit tests); only A1 plumbing-validation on signed/notarized binary remains.
