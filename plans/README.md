# `plans/` — Cadence Source-of-Truth Index

Read this first if you're a new session (Claude / Codex / human) trying to figure out which plan files are authoritative.

## Source-of-truth order (highest → lowest authority)

1. **`plans/CADENCE-CURRENT-EXECUTION.md`** — compact read-first execution truth. Always start here. If anything in the rest of `plans/` disagrees with this file, this file wins.
2. **`plans/CADENCE-OPERATING-STANDARD.md`** — permanent operating discipline (how we work, code quality, trust standards, mode discipline).
3. **`plans/product-north-star.md`** — permanent product vision.
4. **`plans/audit-2026-04-25-claude-full-review/`** — the current authoritative broad review package (13 artifacts: summary, surface-by-surface review, issue register, predictions, UX/UI recommendations, code architecture, cleanup map, runtime testing protocol, feature ideas, rewrite vs patch, roadmaps, open questions). Use these as the canonical "where does the work go next" source for 0.9.7 → 1.0.
5. **`plans/audit-2026-04-25-pre-release/`** — Phase A0–A2 evidence. Feeds the blocker list referenced in `CADENCE-CURRENT-EXECUTION.md`.

## Supporting evidence (not execution truth)

- **`plans/audit-2026-04-25-full-a-z/`** — the prior Codex full A–Z audit. Useful for runtime PNG/JSON evidence and as a comparator. **Several Critical/0.9.7-blocker claims are stale at HEAD** (Sync `file_paths:[]`, Library row keys, Organize Both-mode cache safety, Organize source-blind pagination, Organize conflict resolution keying — all refuted by HEAD code and tests). Cross-reference findings against the Claude full-review audit before acting.

## Reference / historical (do NOT use as execution truth)

- `plans/CADENCE-MASTER-STATUS.md` — supersession-noted; numerics drifted as of 2026-04-25.
- `plans/ARCHITECTURE-PROPOSALS.md` — append-only architecture log. Useful for "why did we choose X" historical reads.
- `plans/AUDIT-PHASE-1A-EVIDENCE.md`, `plans/AUDIT-PHASE-1B-EVIDENCE.md` — pre-2026-04-25 evidence; subsumed by the current audit folders.
- `plans/AUTONOMOUS-WORK-REVIEW.md` — pre-release audit artifact, subsumed.
- `plans/CODEX-HANDOFF-2026-04-25.md`, `plans/RESTART-HANDOFF-2026-04-25.md` — session handoff docs.
- `plans/audit-2026-04-21-beta-readiness/` — earlier discovery audit; superseded.
- `plans/context-diet-2026-04-25/`, `plans/guidance-hygiene-2026-04-25/` — utility folders for the 2026-04-25 hygiene effort.
- `plans/archive/` — frozen history; do not resurrect.

## Files outside `plans/` that are NOT execution truth

- `PICKUP.md` — session resume hint, banner-stamped.
- `WHERE.md` — older nav doc, banner-stamped.
- `.context/*` — historical/redirect stubs, banner-stamped. See `.context/README.md`.
- `~/.claude/projects/.../memory/session-*.md` — global memory; cross-project, not Cadence canon.
- `audit-*.zip` — local zip artifacts; the unzipped folders are the source.

## Operating rule

If you're about to do real work (commit, refactor, ship), the only files you should be reading as authoritative are items 1–5 above plus repo HEAD. Everything else is reference. When in doubt, repo HEAD wins.
