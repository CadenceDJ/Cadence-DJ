# Cadence — Current Execution (read-first)

> **Authoritative as of 2026-04-25 (post-A2.5/A2.6/A2.10 + light-theme RC-polish refresh).** Compact, fast-load. Branch off here, not from `current-plan.md` (archived) or `PICKUP.md` (low-trust).

## Repo

- **HEAD:** `f410cb8` (`fix(health): classify compact badge legibility` · 2026-04-25)
- **Branch:** `main` · 119 local commits ahead of `origin/main` · do NOT push without user confirmation
- **Version:** 0.9.6 across 5 sites — VERSION, package.json, src-tauri/Cargo.toml, src-tauri/tauri.conf.json, src/changelog.ts (no bump this wave)
- **Working tree:** `M PICKUP.md` (handoff hint, not execution truth) plus intentional untracked artifacts only — `?? .claude/rules/` · `?? .codex/` · `?? AGENTS.md` · `?? plans/audit-2026-04-25-claude-full-review.zip` · `?? plans/audit-2026-04-25-full-a-z.zip` · `?? plans/audit-2026-04-25-full-a-z/Archive.zip`. No product-code drift; tree is not clean (PICKUP.md modified by handoff skill, not by this refresh).

## Verification truth (HEAD `f410cb8`)

- `npx tsc --noEmit` — clean
- `npx vitest run` — **15 files / 190 tests passed**
- `npm run runtime:audit` — **14/14 captures · 0 console errors · 0 failed requests** (light + dark main-shell parity; `/tmp/cadence-claude-audit/observations.json`)
- `npm run build` — succeeds (chunk-size warning only)
- `npm audit --audit-level=moderate` — 0 vulnerabilities
- **Rust gates not re-run after `b78a0de`.** The 6 follow-on commits (`a671ffb`, `58d9a8e`, `4272076`, `8da036d`, `f410cb8`) are CSS / TS / docs / harness only — no Rust changed. Latest known Rust validation is at `b78a0de`: `cargo check --lib` clean (13 pre-existing warnings: 12 `objc` FFI macro `cfg(cargo-clippy)` notes + 1 `unused_mut` in `core/credentials.rs:118`); `cargo test --lib` **87 passed · 0 failed · 3 ignored**.

## Release posture

- **0.9.7 = LAST BETA.** Should-fix wave **closed** through `f410cb8` (light-theme RC-polish complete: A2.5/A2.6/A2.10 closed end-to-end; runtime harness extended 9→14 captures with light/dark parity; 5 hardcoded brand-color sites tokenized; V-1 onboarding orbs replaced; HealthPanel sub-12px badges classified per-site). Only notarized-RC validation blockers remain (see below). No further Phase C patches expected — remaining pre-RC work is bounded validation + the A2.7–A2.12 audit sweeps.
- **1.0 = FULL RELEASE.** Ships after Phases D (rewrites) + E (premium polish + token sweep) + F (perf + cold-start) + G (E2E + CI) + H (final audit) + I (release mechanics).
- **Realistic 1.0 calendar:** 6–9 working weeks from 2026-04-25. See `plans/audit-2026-04-25-pre-release/06-AUDIT-EXECUTION-PLAN.md`.

## Phase C status — 12/12 CLOSED

All twelve confirmed 0.9.7 blockers from the audit-2026-04-25-pre-release Phase C list are resolved at HEAD. C-1, C-3+C-14 cluster, C-5, C-9, C-10, C-11, C-12, C-13 patched; C-4, C-6, C-7, C-8 verified-no-fix-needed against HEAD (all four were audit false-positives — line citations referred to non-IPC lines). Per-row evidence lives in commit messages between `cd62abb` and `b78a0de` and in `plans/audit-2026-04-25-pre-release/evidence/A2-*.md`. Cloud canon Option A shipped: R2 / upload surface fully closed (`grep -nR "r2.cloudflarestorage|upload_file_to_url|prepare_cloud_backup|cloudBackup" src/ src-tauri/src/` returns zero matches; `src/lib/cloudBackup.ts` deleted).

## A2 closeout — light-theme RC-polish wave

- **A2.5 source-chip primitive verification — CLOSED.** Foundation `chip-source` contract verified stable; surfaced 5 hardcoded source-identity color sites across `OrganizePanel.css`, `SyncPanel.css`, `BackupsTimeline.css`, `BackupsCleanupModal.css`; all migrated to `--accent-orange/cyan/orchid` tokens (`a671ffb`). Parallel `SourceChip` consolidation (R-11) split out as 1.0/1.1 follow-up — see deferred list.
- **A2.6 visual-fidelity classification — CLOSED for current runtime surfaces.** Onboarding permissions-screen 16-tile floating-bars-logo collage identified as first-impression weakness; replaced with three large soft glass orbs (warm orange / cool purple→cyan / tertiary pink) using token gradients with light-theme overrides + restructured drift keyframes (`58d9a8e`).
- **A2.10 light-theme decision — CLOSED. Option A: light theme officially ships in 0.9.7.** Three bounded commits: runtime-audit harness extended 9 → 14 captures (added 5 main-shell light-mode siblings + locked dark explicitly + seeded `theme: "auto"` in shim so App.tsx's strict equality respects Playwright's colorScheme) (`4272076`); Onboarding light-mode body/footer text contrast 0.45/0.6 → 0.65/0.75 alpha (WCAG AA pass), Backups Reveal light-theme color 0.30 → 0.55 alpha (WCAG AA pass), removed in-product "Light theme may have minor visual inconsistencies" admission from Settings (`8da036d`); HealthPanel sub-12px badge legibility classified per-site — single 10px → 11px design-system-floor consistency bump on `.hp-quality-coach-histo-seg-count`, 12 other sites verified intentional compact-badge patterns and left as-is (`f410cb8`).

## Closeout wave — 22 commits

Authoritative commit slice (newest first; each is single-concern, verification-gated):

| SHA | Concern | Note |
|-----|---------|------|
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

- **A1** — wrong-account `cadence://` mismatch retest on a notarized RC build. **No code path** intercepts mismatch today; only signed-binary validation closes it.
- **4.2** — three-method auth retest (email · Apple · Google) on the distributed app path with screenshots/logs.
- *Escape valves:* (a) cut signed beta build now to validate; (b) Tauri integration-test deep-link harness (S-8 8.7).

### Validation still needed before RC (not code; gates the RC build)

- **A2.7 cold-start audit** · **A2.8 onboarding state-machine** · **A2.9 hardcoded triage** (with the existing "every classification must say release-blocker / 0.9.7 / 1.0 / bounded-rewrite / token-migration / safe-defer with rationale — no sweep later" rule applied to each item) · **A2.11 click-path** · **A2.12 auth deep-link harness** (also serves as the A1 escape valve).
- **HEAD truth re-verification of every Codex-audit "Critical" claim** before patching anything new. C-4, C-6, C-7, C-8 were all audit false-positives this session (line citations were mis-pointed at non-IPC lines). Apply the same skepticism to any future finding.

### Bounded fix-now candidates

**None open at HEAD `f410cb8`.** A2.5 (source-chip), A2.6 (Onboarding visual fidelity for current runtime surfaces), and A2.10 (light-theme decision + RC polish) all closed end-to-end. HealthPanel sub-12px reclassification done (one bumped, twelve verified intentional). Runtime-audit harness extended to 14-capture light/dark parity. Per the operating rule below, any new bounded finding from A2.7–A2.12 that meets bounded + low-risk + quality-improving gets pulled forward; otherwise nothing is currently waiting for a bounded patch.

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
- **Phase B decision freeze:** cloud canon resolved for 0.9.7 (Option A shipped); light-theme decision resolved (Option A — light theme officially supported in 0.9.7, shipped via `4272076` + `8da036d` + `f410cb8`); only A1 escape-valve decision still needs explicit release classification.
- **Push:** never without user confirmation.
- **Git identity for Cadence:** `hello@cadencedj.com` / `CadenceDJ`.
- **Bounded-finding rule** (above) is binding; do not bury bounded findings as "non-blocker" by default.

## Read-first protocol

1. Read this file (`CADENCE-CURRENT-EXECUTION.md`).
2. If working on audit: read only the relevant `plans/audit-2026-04-25-pre-release/` artifact for the active phase, and the matching surface review in `plans/audit-2026-04-25-claude-full-review/01-APP-SURFACE-BY-SURFACE-REVIEW.md` if it covers the same surface.
3. If working on patch: read only the relevant `evidence/A2-*.md` for the patch's source.
4. Use targeted grep / line-range Reads instead of loading 38 KB master-status.
5. Do NOT read `PICKUP.md`, `.context/*`, session-* memory files for execution truth.
6. For rewrite work: read `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` first, then specific evidence files.

## Next active step

A2.5 / A2.6 / A2.10 closed; light theme officially supported for 0.9.7. **Next step: start A2.7 cold-start audit + A2.8 onboarding state-machine in parallel with kicking off the notarized RC build for A1 + 4.2.** A2.9 hardcoded triage / A2.11 click-path / A2.12 auth deep-link harness can run after A2.7+A2.8 or in parallel if capacity allows. No bounded fix-now is currently waiting; pull a finding forward only if it meets the operating rule below (bounded + low-risk + quality-improving).

## Where Phase B decisions land

`plans/audit-2026-04-25-pre-release/B-DECISION-FREEZE.md` (to be created when Phase B begins). Cloud canon resolved (Option A); light-theme resolved (Option A); only A1 escape-valve remains as a Phase B decision.
