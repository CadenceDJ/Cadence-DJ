# Low-Trust File Map (2026-04-25)

Single consolidated list of every file flagged as low-trust / stale / cross-project. Future sessions consult this before any "let me check what X says" instinct.

## Tier 3 — Low-trust but tooling-required (banner-stamped, kept in place)

| File | Why low-trust | Why kept in place |
|------|---------------|-------------------|
| `PICKUP.md` | Handoff-skill draft; "release-ready pending A1+4.2" content superseded by A2.0–A2.4 | `handoff` skill writes here; `orient` reads first; banner-stamped; tooling chain depends on this path |
| `.context/DECISIONS.md` | Append-only history; useful for judgment context, NOT current state | Banner-stamped; preserves decision-log evidence |
| `.context/VERIFY.md` | Checklist starter; release gate is in master-status, not here | Banner-stamped; benign reference; some checklist items still valid |

## Tier 3 — Replaced with redirect stub (path preserved for tooling)

| File | Original size | Now |
|------|---------------|-----|
| `.context/TRUTH.md` | 4 KB | <1 KB redirect to `CADENCE-CURRENT-EXECUTION.md` + audit workspace |
| `.context/ISSUES.md` | 4 KB | <1 KB redirect to `01-RISK-REGISTER.md` + `04-TRUST-FLOW-MAP.md` |

## Tier 3 — Archived (moved out of `plans/` root)

| File | New location | Size | Why archived |
|------|--------------|------|---------------|
| `plans/current-plan.md` | `plans/archive/superseded-2026-04-25/current-plan.md` | 12 KB | Stale "two beta blockers" framing pre-A2; CLAUDE.md no longer points here |
| `plans/SPRINT-BACKLOG.md` | `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` | 24 KB | P0/P1/P2 plan superseded; largest stale file in `plans/` root |

## Tier 4 — Cross-project / global (no-touch; segregation only)

| Source | Status for Cadence |
|--------|---------------------|
| `/Users/nadim/.claude/CLAUDE.md` | Authoritative for cross-project rules (model header, session flow); **NOT Cadence-specific authority** |
| `/Users/nadim/.claude/projects/-Users-nadim/memory/MEMORY.md` | Cross-project router; auto-loaded; **NOT Cadence execution truth** |
| `memory/session-cadence-*.md` (≈10 files) | Per user instruction: **low-trust hint only**; not execution authority |
| `memory/cadence-infra*.md`, `memory/feature-*.md`, `memory/product-*.md` (Cadence-tagged) | Reference for context; **not for current state** |
| `memory/feedback-*` (cross-project) | Out-of-scope for Cadence work |
| `memory/project-pawclear*`, `project-skyyield*`, `project-forcy*`, `project-krk*` | Cross-project; **not relevant** |
| `memory/session-*.md` (non-Cadence: pawclear/krk/forcy/mac-cleanup/claude-os/token-reduction) | Cross-project; **not relevant** |
| `memory/archive/*` (19 files) | Historical; **not active** |

**No banner added to any global memory file.** Project-specific banner text doesn't fit cross-project content. Segregation via this matrix is the hygiene mechanism.

## Tier 3 — Pre-existing archive (already historical)

| Path | Status |
|------|--------|
| `plans/archive/v0.9.4/` | Historical; not active |
| `plans/archive/v0.9.5/` | Historical; not active |
| `plans/archive/README.md` | Archive index |
| `~/.claude/projects/-Users-nadim/memory/archive/` | 19 historical memory files |

## Authoritative reminder (Tier 1 — in case future session forgets)

The ONLY files that should drive Cadence execution decisions:

| Priority | File |
|----------|------|
| 1 | Repo HEAD code |
| 2 | `plans/audit-2026-04-25-pre-release/evidence/A2-*.md` (most recent rigorous trace) |
| 3 | `plans/AUDIT-PHASE-1A-EVIDENCE.md` + `1B-EVIDENCE.md` |
| 4 | `plans/CADENCE-CURRENT-EXECUTION.md` (compact read-first) |
| 5 | `plans/CADENCE-MASTER-STATUS.md` (sprint board + Release Gate) |
| 6 | `plans/audit-2026-04-25-pre-release/00–07` |
| 7 | `plans/CADENCE-OPERATING-STANDARD.md` |
| 8 | `plans/product-north-star.md` |
| 9 | `plans/audit-2026-04-21-beta-readiness/` (preserved baseline) |

If a claim from a Tier-3 or Tier-4 file disagrees with these, the Tier-1 source wins. Update or banner the Tier-3 file; never let it override execution truth.
