# 00 — Current Truth (HEAD `0c0bd18`)

**Audit:** Pre-release re-audit, Phase A0 evidence base
**Date:** 2026-04-25
**HEAD:** `0c0bd187a5ddc3b2231f322ba1b3f49ffff654ba` · `fix(export): partial-fail Activity terminal mapping (Phase 1B audit blocker)` · 2026-04-25 04:57:35 -0400
**Branch:** `main` · 71 local commits ahead of upstream (no push)
**Scope:** macOS-first desktop app; Windows deferred. 0.9.7 = last beta candidate; 1.0 = full release.

---

## Version-file alignment (verified)

| File | Version | Status |
|------|---------|--------|
| `VERSION` | 0.9.6 | ✓ aligned |
| `package.json` | 0.9.6 | ✓ aligned |
| `src-tauri/Cargo.toml` | 0.9.6 | ✓ aligned |
| `src-tauri/tauri.conf.json` | 0.9.6 | ✓ aligned |
| `src/changelog.ts` (latest entry) | 0.9.6 | ✓ aligned (dated 2026-04-07) |

**Pending bump:** 0.9.6 → 0.9.7 across all 5 files + new changelog entry. NOT performed this phase.

## Working-tree state (verified)

```
 M PICKUP.md
 M package-lock.json (postcss 8.5.8 → 8.5.10 npm audit fix)
?? .claude/rules/
?? AGENTS.md
?? plans/AUDIT-PHASE-1A-EVIDENCE.md
?? plans/AUDIT-PHASE-1B-EVIDENCE.md
?? plans/CADENCE-MASTER-STATUS.md
?? plans/audit-2026-04-21-beta-readiness/
```

All untracked artifacts are audit/canon evidence safe to ignore for code-review purposes.

## Commits since the product-quality sweep began (since `2bf1549`, 2026-04-21)

71 commits across 5 days (2026-04-21 → 2026-04-25). Highest-leverage:

- `0c0bd18` — Export partial-fail Activity terminal mapping (Phase 1B blocker fix)
- `192437c` — `#14` reconciliation extracted to tested pure helper
- `4d315a3` — `#14` sidebar/drilldown live-reconcile (band-aid; root cause unfixed)
- `a40119c` — S-5b LibraryCoherenceChip
- `f4115d2` — DangerConfirmModal primitive extracted (1 adopter only — see drift)
- `54e3066` — Sync Conflicts empty-string-write trust fix
- `f76cfb5` — TaskCenter summary stats + virtualized done section
- `f74ba53` / `d494eb5` — S-5a 5.3 cancel primitive on `consolidation_execute` and `batch_analyze_tracks`
- `5441ef9` — semantic primitive layer + unified source chip + touched-surface coherence
- `5c40b08` / `e04428d` — F-6 Account premium pass + F-3 Feedback conversational redesign
- `ca20583` — Export Done gig-eve hero
- `2a4b778` — F-7 Backups trust + precision (timeline scrubber, LATEST badge, amber restore)
- `8003d92` / `cd8af4b` / `41e0c1b` / `388b4cb` — F-1 Quality Coach Slices 1-4
- `195128a` — F-1 Quality Coach Slice 5 (histogram + threshold slider)
- `09bd11c` — F-2 close UpgradeGate hole on Apply-N safe matches
- `9ce436f` / `1a1cc9f` — Sync Conflicts gap-fill + classification
- `b3748f9` / `920745f` / `6981f2c` / `0bb5e59` / `3a2873f` / `bb0c5bd` — F-2 Layers 1-3 + Slices 4-6 + label correction

## Parked lanes (still BLK)

| Lane | What | BLK on | Days BLK | Drift-rule status |
|------|------|--------|----------|--------------------|
| **A1** | Wrong-account mismatch intercept on real `cadence://` deep-link | Notarized binary (deep-link handler only registers on signed macOS builds; dev mode polls via `poll_auth_callback`) | 5+ | Day-7 boundary in 2 days. Drift rule #4: "BLK >7 days, the blocker is likely the work." |
| **4.2** | 3-method auth retest (email / Apple / Google) with screenshots | Notarized binary + real OAuth credentials for the 3-method capture | 5+ | Same |
| **A2** | iCloud backup canon resolution | Decision: ship iCloud only and remove R2 client, or formalize dual-destination | Open | Code shipped on Rust side (`core/backup.rs:128-298`); R2 client still imported by `BackupsPanel.tsx:15` (see 03-HARDCODED-DEBT.md and 04-TRUST-FLOW-MAP.md) |

No escape valve has been proposed for A1 / 4.2 (e.g., Tauri integration-test harness for deep-link receipt). This is a release-process risk, not just a binary-cut risk.

## Audit / evidence inventory

| Document | Status | Source-of-truth weight |
|----------|--------|------------------------|
| `plans/CADENCE-MASTER-STATUS.md` | Last updated 2026-04-23; numeric claims drifted from repo (see contradictions below) | High but **stale** |
| `plans/audit-2026-04-21-beta-readiness/01..09 + README` | 9 audit files + 34 screenshots; baseline | High |
| `plans/AUDIT-PHASE-1A-EVIDENCE.md` | HEAD `192437c`; verified at 0c0bd18 → 4/4 contracts hold | High |
| `plans/AUDIT-PHASE-1B-EVIDENCE.md` | HEAD `192437c`; 1B.3.8 fix landed at 0c0bd18 → verified | High |
| `plans/ARCHITECTURE-PROPOSALS.md` | Static; predates current monolith growth | Reference |
| `plans/current-plan.md` · `PICKUP.md` | Per user instruction: low-trust hint only | Excluded |
| `plans/AUTONOMOUS-WORK-REVIEW.md` | Reference | Reference |

## Contradictions between master-status and repo truth (measured at HEAD)

| Master-status claim | Repo truth | Magnitude |
|---------------------|-----------|-----------|
| `LibraryPanel.tsx 3,263 lines` | `src/panels/LibraryPanel.tsx 3,536 lines` | +273, +8% |
| `HealthPanel.tsx 2,570 lines` | `src/panels/HealthPanel.tsx 3,880 lines` | +1,310, **+51%** |
| `AppShell.tsx 2,141 lines` | `src/AppShell.tsx 2,419 lines` | +278, +13% |
| `841 hardcoded font-sizes` | 975 measured | +134, +16% |
| `744 hardcoded hex colors` | 851 measured | +107, +14% |
| `40 sub-12px font-sizes` | 62 measured | +22, +55% |
| `67 raw invoke() calls scattered across 20 files` (Architecture Proposals) | 160 across 14 files | +93, **+139%** |
| `DangerConfirmModal · rule-of-five threshold reached across 5 destructive-confirm callers` | **1 actual caller** (BackupsCleanupModal); LibraryPanel uses custom `lp-dialog-overlay` at lines 2959, 3402 | False claim |
| `cloudBackup.ts: Talks to the cadencedj.com backup endpoints` (R2) → A2 lane "iCloud-based" | BOTH codepaths shipped: R2 in `src/lib/cloudBackup.ts` (imported by `BackupsPanel.tsx:15`); iCloud full implementation in `src-tauri/src/core/backup.rs:128-298` with passing tests | Canon contradiction LIVE in code |
| `JobQueuePopover / ScanProgressPill — legacy dead code` | Confirmed: zero JSX usage in src/. Files exist on disk (178 + 108 LOC). | Verified |
| Master-status uses `src/HealthPanel.tsx` paths | Files moved to `src/panels/` | All audit cites need re-anchoring |
| Phase 1A/1B contracts at HEAD `192437c` | All 4 audited contracts STILL HOLD at HEAD `0c0bd18` (Sync atomic single-row, buildSourceWriteItems guard, Export partial-fail fix, batch_analyze cancel truthful) | Confirmed ✓ |
| **Undiscovered:** Quality Coach Replace, Duplicates Remove, Backups Cleanup, Missing Files scan all dispatch destructive/long-running IPC with NO `addTask` | Confirmed by trust-flow trace at HEAD; never audited by Phase 1A/1B | New |

## Test / build truth (last verified at `63ee212`, untested at HEAD)

- `tsc --noEmit`: silent (last run)
- `cargo test --lib`: 78/0 (audit-04-21 said 61/0; grew with helper additions)
- `vitest`: 164/164 across 11 helper-test files (`tests/*.test.ts`); pure-function pins only
- `cargo check`: 13 pre-existing warnings (0 new)
- `npm run build`: succeeds; 814 kB unsplit bundle (over 500 kB warning)
- `npm audit`: 0 vulnerabilities (postcss bumped 8.5.8 → 8.5.10 in working tree)
- `cargo audit`: not installed (npm script silently fails)
- **No E2E test exists.** No `playwright.config.*` in repo root. No `tests/e2e/`. The runtime mock harness referenced in audit 08 is a documentation mention; no live harness file in tree.

## Release gates known

| Gate | Status |
|------|--------|
| 0.9.7 release-mechanic checklist (master-status) | All code-side items closed; A1 + 4.2 BLK |
| Trust contract Phase 1A | 4/4 contracts hold at HEAD ✓ |
| Trust contract Phase 1B | 4/4 contracts hold at HEAD ✓ |
| Trust contract — flows NOT in 1A/1B | **NOT AUDITED** — see 04-TRUST-FLOW-MAP.md (6 new red-flag flows surfaced) |
| Architecture rewrite triggers | **NOT EVALUATED** prior to this audit; see 05-REWRITE-WATCHLIST.md |
| Premium-bar review on F-1 / F-3 / F-6 / F-7 | NOT performed; just code-shipped |
| Cold-start performance on 40k library | Never measured |
| E2E coverage on critical flows | 0 tests |
| CI gate / branch protection | None |

## Sources used (this artifact)

- `git log -1`, `git status --short`, `git branch --show-current`, `git log --since="14 days ago"`
- `wc -l` on all files in `src/`, `src-tauri/src/`
- `grep -rE` on hex colors, font-sizes, sub-12px, invoke<>, addTask, markX
- `plans/CADENCE-MASTER-STATUS.md`
- `plans/audit-2026-04-21-beta-readiness/*`
- `plans/AUDIT-PHASE-1A-EVIDENCE.md` · `plans/AUDIT-PHASE-1B-EVIDENCE.md`
- `plans/ARCHITECTURE-PROPOSALS.md`
- Subagent: trust-flow code-trace at HEAD `0c0bd18`
- Subagent: primitive-duplication + concern-mixing scan
- Direct read of `src/lib/cloudBackup.ts`, `src-tauri/src/core/backup.rs`, `src/AppShell.css` (token definitions)

Explicit non-sources: `current-plan.md`, `PICKUP.md`, `MEMORY.md`, session memory files (per user instruction).
