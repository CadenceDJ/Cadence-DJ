# Source-of-Truth Matrix (2026-04-25)

The single answer to: **"Where do I look for the current truth on X?"** Future Claude / Codex / human sessions read this matrix first.

## Tier 1 — Authoritative (use as execution truth)

| Subject | File / source |
|---------|---------------|
| **Sprint board + Release Gate** | `plans/CADENCE-MASTER-STATUS.md` (with 2026-04-25 supersession note for numerics) |
| **Operating standard / role / discipline** | `plans/CADENCE-OPERATING-STANDARD.md` |
| **Product vision** | `plans/product-north-star.md` |
| **Project rules** | `/Users/nadim/Projects/cadence/dj/CLAUDE.md` |
| **Premium standards (no-monolith / hardcoded / Activity / visual)** | `plans/audit-2026-04-25-pre-release/07-PREMIUM-STANDARDS-ADDENDUM.md` |
| **Current truth snapshot at HEAD** | `plans/audit-2026-04-25-pre-release/00-CURRENT-TRUTH.md` |
| **Risk register** | `plans/audit-2026-04-25-pre-release/01-RISK-REGISTER.md` |
| **Structural inventory (file sizes / concerns / primitives)** | `plans/audit-2026-04-25-pre-release/02-STRUCTURAL-INVENTORY.md` |
| **Hardcoded debt (counts + classification)** | `plans/audit-2026-04-25-pre-release/03-HARDCODED-DEBT.md` |
| **Trust flow contracts** | `plans/audit-2026-04-25-pre-release/04-TRUST-FLOW-MAP.md` |
| **Rewrite watchlist (10 items)** | `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` |
| **Audit phase plan / forward path** | `plans/audit-2026-04-25-pre-release/06-AUDIT-EXECUTION-PLAN.md` |
| **Phase 1A trust-contract evidence** | `plans/AUDIT-PHASE-1A-EVIDENCE.md` (re-verified at HEAD by A2-1) |
| **Phase 1B trust-contract evidence** | `plans/AUDIT-PHASE-1B-EVIDENCE.md` (re-verified at HEAD by A2-1) |
| **A2.0–A2.3 evidence** | `plans/audit-2026-04-25-pre-release/evidence/A2-0..A2-3-*.md` |
| **2026-04-21 baseline audit (9 docs + 34 screenshots)** | `plans/audit-2026-04-21-beta-readiness/` |
| **Repo state of truth** | `git log` / working tree at HEAD `0c0bd18` |

## Tier 2 — Reference (use for context, not execution)

| Subject | File / source |
|---------|---------------|
| Architecture proposals (pre-A2 sizing) | `plans/ARCHITECTURE-PROPOSALS.md` |
| Per-slice autonomous work log | `plans/AUTONOMOUS-WORK-REVIEW.md` (append-only) |
| Prompt templates | `.context/prompts/*` |
| Pre-0.9.4/0.9.5 history | `plans/archive/` |

## Tier 3 — Low-trust / Stale / Historical (banners applied; do NOT use as execution truth)

| File | Why low-trust | Banner-added |
|------|---------------|--------------|
| `PICKUP.md` | "Release-ready pending A1+4.2" framing superseded by A2.0–A2.3 (7 NEW 0.9.7 blockers); tooling-required (orient skill) | ✓ |
| `plans/current-plan.md` | "Two beta blockers" framing from 2026-04-21 superseded by master-status + A2 | ✓ |
| `plans/SPRINT-BACKLOG.md` | P0/P1/P2 plan superseded by master-status sprint board + A2 risk register | ✓ |
| `plans/CADENCE-MASTER-STATUS.md` (specific numerics only) | Line counts +51%, hex / font-size / sub-12px counts grew, DangerConfirmModal "rule-of-five" claim was false | Supersession note added |
| `.context/TRUTH.md` | 9 days stale; file paths wrong (HealthPanel.tsx is in `src/panels/` not `src/`); panel structure outdated | ✓ |
| `.context/DECISIONS.md` | Historical decision log; useful but not execution truth; "OPEN: cloud direction" superseded by Phase B-pending | ✓ |
| `.context/ISSUES.md` | Open items now in audit risk register; specifics drifted | ✓ |
| `.context/VERIFY.md` | Checklist starter; release gate is in master-status, not here | ✓ |

## Tier 4 — Cross-project / Global (do NOT use as Cadence execution truth)

These are personal cross-project guidance the user maintains for the multi-project Claude OS. They are **not** Cadence-execution authoritative regardless of any Cadence references inside them.

| Source | Status for Cadence |
|--------|---------------------|
| `/Users/nadim/.claude/CLAUDE.md` (global rules) | Authoritative for cross-project rules (model choice header, session flow, terminology), **not** for Cadence-specific product / audit decisions |
| `/Users/nadim/.claude/projects/-Users-nadim/memory/MEMORY.md` (index) | Auto-loaded; cross-project routing; **not** Cadence execution truth |
| `memory/session-cadence-*.md` | Per user instruction: **low-trust hint only**; not execution authority |
| `memory/cadence-infra*.md`, `memory/feature-*.md`, `memory/product-*.md` (Cadence-tagged) | Reference — useful for context, not for current state |
| All other-project files in `memory/` | Not relevant to Cadence work; do not interpret |
| `memory/archive/` | Historical; not active |

**No banner added** to any global-memory file: project-specific banner text doesn't fit cross-project content; segregation via this matrix is the hygiene mechanism.

## Quick decision rules for future sessions

1. **"What is the current state?"** → `plans/CADENCE-MASTER-STATUS.md` + `plans/audit-2026-04-25-pre-release/00-CURRENT-TRUTH.md`. Do NOT read `PICKUP.md` for current state.
2. **"What ships in 0.9.7?"** → `plans/audit-2026-04-25-pre-release/01-RISK-REGISTER.md` + `04-TRUST-FLOW-MAP.md` + `06-AUDIT-EXECUTION-PLAN.md` Phase C.
3. **"What gets rewritten before 1.0?"** → `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` (10 items, do not silently shrink).
4. **"What contract holds for trust flows?"** → `plans/AUDIT-PHASE-1A-EVIDENCE.md` + `1B-EVIDENCE.md` + `evidence/A2-1-rust-code-trace.md` + `A2-2-terminal-state-guard-sweep.md` + `A2-3-activity-task-center-coverage.md`.
5. **"What audits remain?"** → `06-AUDIT-EXECUTION-PLAN.md` Phase A2.4–A2.12.
6. **"What's the working standard / no-monolith / hardcoded rule?"** → `07-PREMIUM-STANDARDS-ADDENDUM.md`.
7. **"Where's a file I touched 3 weeks ago?"** → `git log -p --follow <file>` first; PICKUP/session-files are low-trust.

## Authority cascade

If two authoritative sources disagree, the order of precedence is:

1. **Repo HEAD code** (truth-by-execution)
2. **A2 evidence files** (most recent rigorous trace)
3. **Phase 1A / 1B evidence**
4. **`plans/CADENCE-MASTER-STATUS.md`** (sprint board + Release Gate)
5. **`plans/CADENCE-OPERATING-STANDARD.md`** (operating discipline)
6. **`plans/product-north-star.md`** (vision)

A claim in master-status that contradicts repo HEAD or A2 evidence loses.

## What this hygiene pass did NOT change

- No deletions.
- No archive moves (banners only).
- No global memory edits.
- No content rewrites of any guidance file (only top-of-file banners or supersession notes).
- No `.claude/` (global) edits.
- No tooling-chain breakage: `orient`, `handoff`, `pickup`, all session skills still find expected files at expected paths.
