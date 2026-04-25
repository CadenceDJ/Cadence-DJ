# Guidance Inventory (2026-04-25)

Complete inventory of guidance files inspected during Part 1 hygiene. Every file × current state × authority class.

## Project rules

| File | Last touched | Authority | Notes |
|------|--------------|-----------|-------|
| `/Users/nadim/Projects/cadence/dj/CLAUDE.md` | static | **Authoritative** | Cadence project rules. Locked product standard, working style, anti-drift rules. No-touch. |

## Project canon (`plans/`)

| File | Last touched | Authority | Action |
|------|--------------|-----------|--------|
| `plans/CADENCE-MASTER-STATUS.md` | 2026-04-23 | **Authoritative — primary canon** with known numeric drift | Supersession note added at top pointing to A2 evidence. Sprint board + Release Gate retained as canon. |
| `plans/CADENCE-OPERATING-STANDARD.md` | 2026-04-18 | **Authoritative** | No-touch. Operating discipline, role framing, anti-drift rules. Aligns with locked standard. |
| `plans/product-north-star.md` | 2026-04-01 | **Authoritative — vision doc** | No-touch. Product vision; durable. |
| `plans/AUDIT-PHASE-1A-EVIDENCE.md` | 2026-04-25 | **Authoritative — evidence** | No-touch. Trust-flow Phase 1A code-trace. Re-verified at HEAD by A2.1. |
| `plans/AUDIT-PHASE-1B-EVIDENCE.md` | 2026-04-25 | **Authoritative — evidence** | No-touch. Phase 1B + the 0c0bd18 ExportPanel partial-fail fix entry. |
| `plans/ARCHITECTURE-PROPOSALS.md` | 2026-04-06 | **Reference — pre-A2** | No-touch. Useful but pre-A2 sizing data; A2 supersedes specific numerics. |
| `plans/AUTONOMOUS-WORK-REVIEW.md` | 2026-04-24 | **Append-only history log** | No-touch. Per-slice work log; useful audit trail. |
| `plans/current-plan.md` | 2026-04-21 | **STALE / LOW-TRUST** | Banner added. Superseded by master-status sprint board + A2 evidence. |
| `plans/SPRINT-BACKLOG.md` | 2026-04-21 | **STALE / LOW-TRUST** | Banner added. P0/P1/P2 plan superseded; baseline preserved in `audit-2026-04-21-beta-readiness/`. |
| `plans/archive/` | 2026-04-15 | **Already archived** | No-touch. Historical (v0.9.4, v0.9.5). |

## Project current audit (`plans/audit-2026-04-25-pre-release/`)

| Path | Authority |
|------|-----------|
| `00-CURRENT-TRUTH.md` ... `06-AUDIT-EXECUTION-PLAN.md` | **Authoritative — A0/A1 evidence** |
| `07-PREMIUM-STANDARDS-ADDENDUM.md` | **Authoritative — standards lock** |
| `evidence/A2-0..A2-3-*.md` | **Authoritative — A2.0–A2.3 evidence** |
| `raw/` | Reserved for future raw measurement dumps |

## Project audit baseline (`plans/audit-2026-04-21-beta-readiness/`)

| Path | Authority |
|------|-----------|
| `01-sync-coherence.md` ... `09-deep-runtime-ux-audit.md` | **Authoritative for that snapshot** — A2.4+ may close specific items but the audit corpus is preserved |
| `README.md` + `shots/` (34 screenshots) | **Reference / evidence** |

## Project context (`.context/`)

| File | Last touched | Authority | Action |
|------|--------------|-----------|--------|
| `.context/TRUTH.md` | 2026-04-16 | **STALE / LOW-TRUST** | Banner added. 9 days stale; line counts wrong; canon contradicts repo. |
| `.context/DECISIONS.md` | 2026-04-20 | **HISTORICAL — append-only log** | Banner added. Useful as decision-log reference; not execution truth. |
| `.context/ISSUES.md` | 2026-04-20 | **STALE / LOW-TRUST** | Banner added. Open items now reflected in audit risk register. |
| `.context/VERIFY.md` | 2026-04-16 | **HISTORICAL — checklist starter** | Banner added. Use only as starter; release gate is in master-status. |
| `.context/prompts/audit.md` | static | **Reference — prompt template** | No-touch. Template, not execution truth. |
| `.context/prompts/handoff.md` | static | **Reference — template** | No-touch. |
| `.context/prompts/narrow-patch.md` | static | **Reference — template** | No-touch. |
| `.context/prompts/prod-triage.md` | static | **Reference — template** | No-touch. |
| `.context/prompts/verification.md` | static | **Reference — template** | No-touch. |

## Project pickup

| File | Last touched | Authority | Action |
|------|--------------|-----------|--------|
| `PICKUP.md` | 2026-04-25 | **STALE / LOW-TRUST** | Banner added. "Release-ready pending A1+4.2" framing superseded by A2.0–A2.3 7-blocker list. Tooling-required (orient skill). Banner top; content not rewritten. |

## Global Claude OS (cross-project)

| File | Authority | Action |
|------|-----------|--------|
| `/Users/nadim/.claude/CLAUDE.md` | **Authoritative — global rules** | No-touch. Cross-project; banner text wouldn't fit. Segregation via SOURCE-OF-TRUTH-MATRIX. |

## Global memory (`/Users/nadim/.claude/projects/-Users-nadim/memory/`)

71 files (52 active + 19 archived). 11 are Cadence-relevant. **No-touch on any file** — global memory is cross-project; segregation via SOURCE-OF-TRUTH-MATRIX only.

| Cadence-relevant | Authority |
|------------------|-----------|
| `MEMORY.md` (index) | Cross-project; auto-loaded; NOT Cadence execution truth |
| `cadence-infra.md`, `cadence-infra-keys.md`, `apple-developer.md` | Reference — infra notes |
| `feature-oauth-desktop.md`, `feature-smart-playlists-set-roles.md`, `feature-track-analysis.md` | Reference — feature scope notes |
| `feedback-deploy-cadence.md` | Reference — operating preference |
| `product-beatport-provider-rule.md`, `product-desktop-primary-surface.md`, `product-missing-tags-cleanup-rule.md`, `product-ux-dj-lens.md` | Reference — product rules |
| `project-cadence-ai-vision.md` | Reference — vision (sister project) |
| `session-cadence-*.md` (≈10 files) | **Per user instruction: low-trust hint only** — NOT execution truth |

| Other-project files | Authority for Cadence |
|---------------------|----------------------|
| `feedback-krk-*`, `feedback-skyyield-*`, `feedback-supabase-*`, `feedback-sfmc-*` | Cross-project rules; NOT Cadence execution; do NOT apply Cadence-specific banners |
| `project-pawclear*`, `project-skyyield-*`, `project-forcy-*`, `project-krk-*`, `project-admin-portal-*` | Cross-project; not relevant to Cadence execution |
| `session-pawclear-*`, `session-krk-*`, `session-forcy-*`, `session-mac-cleanup-*`, `session-claude-os-*`, `session-token-reduction-*` | Cross-project sessions; not relevant |
| `archive/*` (19 files) | Historical; not active |

## Snapshot

`/Users/nadim/Downloads/cadence-guidance-2026-04-25-060726.zip` (5.8 MB, 260 files) — point-in-time snapshot of all guidance directories. Reference only; not synced.

## Counts

- **Authoritative project files:** 13 (1 project CLAUDE.md + 7 plans/ canon + 1 master-status with supersession note + 4 audit workspaces evidence + the audit baseline)
- **Banner-added (low-trust, project-local):** 8 (PICKUP, current-plan, SPRINT-BACKLOG, .context/TRUTH, .context/DECISIONS, .context/ISSUES, .context/VERIFY, master-status supersession-note flavor)
- **Reference-only project (no-touch):** 7 (plans/CADENCE-OPERATING-STANDARD, plans/product-north-star, plans/ARCHITECTURE-PROPOSALS, plans/AUTONOMOUS-WORK-REVIEW, plans/AUDIT-PHASE-1A-EVIDENCE, plans/AUDIT-PHASE-1B-EVIDENCE, .context/prompts/×5)
- **Global no-touch:** 1 CLAUDE.md + 71 memory files (11 Cadence-relevant, 60 cross-project / archive)
- **Snapshot zip:** 1 (5.8 MB)
