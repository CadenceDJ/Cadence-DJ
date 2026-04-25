# Cadence — Session Pickup

> **NOT EXECUTION TRUTH** (banner-stamped 2026-04-25). For current execution decisions, read `plans/CADENCE-CURRENT-EXECUTION.md` and `plans/README.md`. This file is preserved as a session-resume hint only.

**Resume keyword:** `cadence-c5-c3c14-cluster-0425`
**Authoritative for execution:** `plans/CADENCE-CURRENT-EXECUTION.md` + repo HEAD `d18df73`.
**Read first after restart:** `plans/CADENCE-CURRENT-EXECUTION.md`. Do NOT use this PICKUP.md as the sole source of truth — canon files lead.

## Current State

Five commits closed 0.9.7 Phase C engineering: C-5 Backups Cleanup re-routed through Activity with truthful per-item failure surfacing and accurate freed-bytes reporting; the C-3 + C-14 Duplicate Cleanup Preservation cluster shipped end-to-end (frontend `buildDupCleanupSubstitutes` helper with 10 unit tests, Rust IPC signature extension on both `remove_rekordbox_track_refs` and `remove_serato_track_refs`, UPDATE-with-NOT-EXISTS substitute for `djmdSongPlaylist` inside the existing `with_transaction`, new `substitute_or_remove_otrk_blocks` for Serato per-crate replace-and-dedup, 4 in-memory-SQLite tests + 5 Serato substitute tests). Tooling-protocol drift was caught and corrected (added `/plan` and `/ultraplan` availability protocol to `CADENCE-OPERATING-STANDARD.md`). Phase C is now empty: 6 patched · 4 refuted · 11 of 12 0.9.7 blockers closed; only **C-13 Cloud canon resolution** remains, blocked on a product decision.

## Repo

- Branch: `main` · HEAD `d18df73` · **91 local commits ahead of `origin/main`** (do NOT push without explicit user confirmation)
- Working tree (intentional uncommitted, do NOT touch):
  - `M PICKUP.md` (this file — being overwritten this turn)
  - `M package-lock.json` — postcss 8.5.8 → 8.5.10 audit-fix; awaits separate `chore(deps)` commit
  - `?? .claude/rules/` — system-loaded TS/Rust rules; user-controlled config
  - `?? .codex/` — pre-existing; not session-authored
  - `?? AGENTS.md` — pre-existing; not session-authored
- Version: 0.9.6 across all 5 version files
- Gates green: `tsc --noEmit` clean · `vitest` **174 / 174** (164 baseline + 10 helper) · `cargo test --lib` **87 passed / 0 failed / 3 ignored** (78 baseline + 4 SQL + 5 Serato) · cargo check warnings unchanged from baseline

## Commits This Session (5)

| SHA | Summary |
|-----|---------|
| `d18df73` | chore(plans): mark C-3/C-14 cluster patched at 40af55d — playlist refs preserved during duplicate cleanup |
| `40af55d` | fix(duplicates): C-3/C-14 preserve playlist refs during duplicate cleanup |
| `08e2c78` | chore(standard): document /plan and /ultraplan availability protocol |
| `23b4e80` | chore(plans): mark C-5 patched at 131fd18 — Backups cleanup Activity-routed with per-item failure truth |
| `131fd18` | fix(backups): C-5 route cleanup through Activity with per-item failure truth |

## Remaining 0.9.7 Blockers

1. **C-13 — Cloud canon resolution.** Product decision-pending. Three paths to choose from:
   - (i) iCloud-only + remove R2 client
   - (ii) Formalize dual destination with explicit user choice
   - (iii) Hide cloud surface until 1.1
   Files when chosen: `cloudBackup.ts` + `core/backup.rs`. No code work safe to start before the decision lands.

After C-13 ships, the release gate moves to **A1** (wrong-account mismatch intercept on real `cadence://` deep-link) and **4.2** (3-method auth retest with screenshots) — both BLK on a notarized binary (5+ days). Escape valves: signed-beta-build cut today; Tauri integration-test deep-link harness (S-8 8.7).

## Carry-forward findings (not absorbed this session)

- **R-1 watchlist still open:** HealthPanel.tsx now ~3,924 lines (negligible delta this session). Not worsened by C-3/C-14 — substitute computation is one-line builds at 2 callsites.
- **Whole-crate Rust style drift:** `cargo fmt --check` would currently reformat ~30 unrelated `core/*.rs` files. Worth a separate `chore(style)` PR; do not bundle with release-blocker work.
- **Three-branch terminal-mapping pattern repeats:** `BackupsPanel::handleCleanup`, `BackupsPanel::executeRestore`, `applyBucket`, `applyDupActions` all follow the same `markCompleted | markNeedsReview | markFailed` shape. A `runActivityTask(...)` helper extraction is opportunistic — defer until a 4th near-duplicate appears.
- **Cluster-resolve UX copy:** the duplicate-resolution screen does not currently tell the user that playlist refs will be preserved. Pre-cleanup confirmation could note "Playlist placement will be moved to the kept track where safe." Logged as UX follow-up.
- **Serato path leading-`/` convention:** my substitute mirrors Cadence's existing build pattern (strip leading `/` before encoding). If Serato itself writes paths with leading `/` on some platforms, dedup matching could miss. Verify against real Serato file inspection in a future audit pass.

## Next Best Step

**C-13 Cloud canon resolution** — bring the three product options to the user with risk + effort estimates. After C-13 ships, 0.9.7 engineering is fully closed and the release gate is exclusively A1/4.2 notarized-binary validation.

## How to Resume

```
Cadence only.
Read /Users/nadim/Projects/cadence/dj/plans/CADENCE-CURRENT-EXECUTION.md first.
HEAD is d18df73. 91 commits ahead of origin/main — do NOT push.
Remaining 0.9.7 work: C-13 Cloud canon (product decision, then code).
```
