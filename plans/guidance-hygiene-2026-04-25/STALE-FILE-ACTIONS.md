# Stale-File Actions (2026-04-25)

Per-file action with rationale.

## Banner-only actions (8 files)

| # | File | Rationale | Banner type |
|---|------|-----------|-------------|
| 1 | `PICKUP.md` | Tooling-required (orient skill reads this first); content "release-ready pending A1+4.2" superseded by A2.0–A2.3 7-blocker list. Don't break tooling chain by archiving. | STALE / LOW-TRUST + redirect to audit workspace |
| 2 | `plans/current-plan.md` | 2026-04-21 understanding ("two beta blockers"); pre-A2 framing. Master-status sprint board is the live narrative now. | STALE / LOW-TRUST + redirect |
| 3 | `plans/SPRINT-BACKLOG.md` | P0/P1/P2 plan from 2026-04-21 audit baseline; superseded by master-status sprint board + A2 risk register. | STALE / LOW-TRUST + redirect |
| 4 | `plans/CADENCE-MASTER-STATUS.md` | Primary canon, but specific numerics drifted (HealthPanel +51%, hex / font-size / sub-12px counts grew, DangerConfirmModal "rule-of-five" claim false). | **Supersession note** (less aggressive — file still authoritative for sprint structure) |
| 5 | `.context/TRUTH.md` | 9 days stale; file paths wrong; panel structure outdated. orient/handoff skills read this. | STALE / LOW-TRUST + redirect |
| 6 | `.context/DECISIONS.md` | Append-only history log. "OPEN cloud direction" entry superseded by Phase B-pending. Useful reference; not execution truth. | HISTORICAL / LOW-TRUST + redirect |
| 7 | `.context/ISSUES.md` | Open items now reflected in audit risk register; specifics drifted. | STALE / LOW-TRUST + redirect |
| 8 | `.context/VERIFY.md` | Checklist starter; 0.9.7-specific release gate is in master-status, not here. | HISTORICAL / OK-TRUST + redirect |

## No-touch (project files; already authoritative)

- `plans/CADENCE-OPERATING-STANDARD.md` — operating discipline; aligns with locked standard
- `plans/product-north-star.md` — vision doc; durable
- `plans/AUDIT-PHASE-1A-EVIDENCE.md` — Phase 1A trust-contract evidence; re-verified at HEAD
- `plans/AUDIT-PHASE-1B-EVIDENCE.md` — Phase 1B + 0c0bd18 fix; re-verified at HEAD
- `plans/ARCHITECTURE-PROPOSALS.md` — pre-A2 reference; sizing data superseded by A2 but principles durable
- `plans/AUTONOMOUS-WORK-REVIEW.md` — append-only per-slice work log; useful audit trail
- `plans/audit-2026-04-25-pre-release/*` — current audit workspace; primary authority
- `plans/audit-2026-04-21-beta-readiness/*` — preserved baseline; do not edit
- `plans/archive/*` — already historical
- `.context/prompts/*` — prompt templates; static; not state
- `/Users/nadim/Projects/cadence/dj/CLAUDE.md` — project rules; locked

## No-touch (global / cross-project)

- `/Users/nadim/.claude/CLAUDE.md` — cross-project rules; project-specific banner text wouldn't fit
- `/Users/nadim/.claude/projects/-Users-nadim/memory/` — all 71 files (52 active + 19 archived)
  - Cadence-relevant entries (~11) — segregation via `SOURCE-OF-TRUTH-MATRIX.md` only
  - Other-project entries (~60) — no relevance to Cadence; out of scope for this hygiene pass
  - User instruction: "Do not wipe global memory blindly. Do not destroy evidence."

## No deletions, no archives, no rewrites

- **0 files deleted.**
- **0 files moved to archive.** (Banner-only strategy preserves orient / handoff / pickup tooling chain.)
- **0 file contents rewritten.** (Banners are top-of-file only.)

## Rationale for banner-only over archive-move

Archive-move would:
- Break the orient skill's reads on `PICKUP.md`, `.context/TRUTH.md`, etc.
- Force every future session to re-discover the canon redirection through trial and error.
- Risk losing decision-log history (DECISIONS.md is append-only by design).
- Feel like cleanup theater while not preventing drift (an archived file is just as readable as a banner-stamped file when an agent reads it directly).

Banner-add achieves the goal — future agents see "STALE / LOW-TRUST" + redirect at the top — without the side effects.

## Rationale for not editing global files

The user explicitly directed: "Do not wipe global memory blindly. Do not destroy evidence." Global memory contains cross-project state (KRK, SkyYield, PawClear, Forcy, WALDN, SUM'N DFRNT, mac-cleanup, claude-os hardening, token-reduction sessions). A Cadence-specific banner ("Use plans/CADENCE-MASTER-STATUS.md") on global files would be wrong for non-Cadence contexts. Segregation via `SOURCE-OF-TRUTH-MATRIX.md` Tier-4 is the correct hygiene mechanism.

## Verification checklist

After this pass, a fresh agent at session start should:
- Read CLAUDE.md (auto) → no surprise; locked product standard.
- Read MEMORY.md (auto, global) → no surprise; cross-project router.
- If they run `orient` → reads PICKUP.md → first thing they see is the STALE banner pointing to audit workspace + master-status. Drift prevented.
- If they read `.context/TRUTH.md` → STALE banner → redirect.
- If they read `current-plan.md` or `SPRINT-BACKLOG.md` → STALE banner → redirect.
- If they read `CADENCE-MASTER-STATUS.md` → supersession note at top → know to cross-check numerics with A2.

The hygiene goal is achieved with 8 surgical edits + 4 artifacts; no destruction, no tooling breakage.
