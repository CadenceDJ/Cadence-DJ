# Context Diet — Inventory (2026-04-25)

Per-file action and rationale, expanding on the prior `guidance-hygiene-2026-04-25/` pass with actual archive moves where appropriate.

## Project canon (`plans/`)

| File | Size | Action | Rationale |
|------|------|--------|-----------|
| `plans/CADENCE-CURRENT-EXECUTION.md` | NEW | **CREATED** | Compact (<250 lines) read-first execution-truth file. Project CLAUDE.md updated to point here. |
| `plans/CADENCE-MASTER-STATUS.md` | 38 KB | **KEEP — primary canon** | Supersession note already at top (from prior hygiene pass). Largest authoritative doc; future agents grep first. |
| `plans/CADENCE-OPERATING-STANDARD.md` | 12 KB | **KEEP — durable** | Operating discipline; not stale. |
| `plans/product-north-star.md` | 4 KB | **KEEP — vision** | Durable. |
| `plans/AUDIT-PHASE-1A-EVIDENCE.md` | 19 KB | **KEEP — evidence** | Re-verified at HEAD by A2-1. |
| `plans/AUDIT-PHASE-1B-EVIDENCE.md` | 23 KB | **KEEP — evidence** | Re-verified at HEAD by A2-1. |
| `plans/ARCHITECTURE-PROPOSALS.md` | 4 KB | **KEEP — durable reference** | Pre-A2 sizing data superseded but principles durable. |
| `plans/AUTONOMOUS-WORK-REVIEW.md` | 13 KB | **KEEP — append-only log** | Per-slice work history. |
| `plans/current-plan.md` | 12 KB | **ARCHIVED** → `plans/archive/superseded-2026-04-25/current-plan.md` | Stale "two beta blockers" framing pre-A2. CLAUDE.md no longer points here. |
| `plans/SPRINT-BACKLOG.md` | 24 KB | **ARCHIVED** → `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` | P0/P1/P2 plan superseded by master-status sprint board + audit risk register. Largest stale file in plans/ root. |
| `plans/audit-2026-04-25-pre-release/` (8 files + evidence/) | 100+ KB total | **KEEP — current authoritative** | A0-A1 + A2.0-A2.4 evidence. |
| `plans/audit-2026-04-21-beta-readiness/` (9 files + 34 screenshots) | 5.6 MB | **KEEP — preserved baseline** | Authoritative for that snapshot. |
| `plans/archive/v0.9.4`, `v0.9.5`, `README.md` | varies | **KEEP — historical** | Already archived. |
| `plans/audit-2026-04-25-pre-release/raw/` | empty | **DELETED** | Empty folder I created earlier and never used. |
| `plans/.DS_Store` | small | **DELETED** | macOS Finder artifact. |

## Project context (`.context/`)

| File | Size before | Size after | Action | Rationale |
|------|-------------|------------|--------|-----------|
| `.context/TRUTH.md` | 4 KB | <1 KB | **REPLACED with redirect stub** | Orient skill expects path; minimal stub points to `CADENCE-CURRENT-EXECUTION.md`. Original archived in zip snapshot. |
| `.context/ISSUES.md` | 4 KB | <1 KB | **REPLACED with redirect stub** | Same; redirects to `01-RISK-REGISTER.md` + `04-TRUST-FLOW-MAP.md`. |
| `.context/DECISIONS.md` | 12 KB | unchanged | **BANNER-ONLY (kept from prior pass)** | Append-only history; valuable judgment context; per user "do not destroy evidence." |
| `.context/VERIFY.md` | 4 KB | unchanged | **BANNER-ONLY (kept from prior pass)** | Checklist starter; benign reference. |
| `.context/prompts/*` (5 templates) | varies | unchanged | **KEEP — templates** | Static; not state. |

## Project pickup

| File | Action |
|------|--------|
| `PICKUP.md` | **BANNER-ONLY (kept from prior pass)** — handoff-skill writes here; orient reads first; banner sufficient. Tooling-required. |

## Project rules

| File | Action |
|------|--------|
| `/Users/nadim/Projects/cadence/dj/CLAUDE.md` | **UPDATED** — "Active execution plan" repointed from `current-plan.md` to `CADENCE-CURRENT-EXECUTION.md`; added explicit "do NOT use as execution truth" list and archive note. |

## Global (cross-project)

Both no-touch (per user instruction "do not wipe global memory blindly"):

- `/Users/nadim/.claude/CLAUDE.md` — global rules; cross-project authority for non-Cadence concerns
- `/Users/nadim/.claude/projects/-Users-nadim/memory/` — 71 files (52 active, 19 archived). 11 Cadence-related; 60 cross-project. Segregation only via `LOW-TRUST-FILE-MAP.md`.

## New artifacts created in this pass

`plans/context-diet-2026-04-25/`:
- `CONTEXT-DIET-INVENTORY.md` (this file)
- `ARCHIVE-DELETE-PLAN.md` (manifest of archives + deletes)
- `READ-FIRST-PROTOCOL.md` (binding rule for future sessions)
- `LARGE-FILE-INDEX.md` (size-aware load policy)
- `LOW-TRUST-FILE-MAP.md` (consolidated Tier-3/4 list)

`plans/CADENCE-CURRENT-EXECUTION.md` — new compact read-first canon.

## Counts vs prior pass

|  | Prior (`guidance-hygiene-2026-04-25/`) | This pass (`context-diet-2026-04-25/`) |
|---|---|---|
| Files banner-stamped | 8 | (kept) 5 (PICKUP, DECISIONS, VERIFY, master-status supersession, .context/* now-stub'd) |
| Files moved to archive | 0 | **2** (`current-plan.md`, `SPRINT-BACKLOG.md`) |
| Files replaced with stub | 0 | **2** (`.context/TRUTH.md`, `.context/ISSUES.md`) |
| Files deleted | 0 | **2** (`raw/` empty folder, `.DS_Store`) |
| Files created | 4 hygiene artifacts | **5 diet artifacts + 1 new canon (`CADENCE-CURRENT-EXECUTION.md`)** |
| Project CLAUDE.md updated | no | **yes** (canonical pointer + low-trust list) |
| Global files touched | 0 | 0 (unchanged) |
