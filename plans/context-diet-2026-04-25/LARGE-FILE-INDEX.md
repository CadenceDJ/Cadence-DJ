# Large-File Index (2026-04-25)

Every file ≥10 KB in `plans/` (active workspaces only) with a "load only if X" reason. Future agents grep before they load.

## Active large files

| Size | File | Load only if |
|------|------|--------------|
| 38 KB | `plans/CADENCE-MASTER-STATUS.md` | You need the full sprint board / Release Gate. For specific blockers, grep first. **Note:** Has 2026-04-25 supersession note for numerics — A2 evidence wins on counts. |
| 24 KB | `plans/AUDIT-PHASE-1B-EVIDENCE.md` | You need to verify a Phase 1B trust contract (Organize / Backups / Export / batch_analyze cancel). |
| 19 KB | `plans/AUDIT-PHASE-1A-EVIDENCE.md` | You need to verify a Phase 1A trust contract (Sync / Sync Conflicts / F-2 safe apply). |
| 19 KB | `plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md` | You're scoping a rewrite candidate (R-1 through R-10). |
| 14 KB | `plans/audit-2026-04-25-pre-release/04-TRUST-FLOW-MAP.md` | You're touching a trust flow OR resolving a 0.9.7 blocker that crosses flows. |
| 13 KB | `plans/AUTONOMOUS-WORK-REVIEW.md` | You need per-slice work history. Append-only log. |
| 12 KB | `plans/audit-2026-04-25-pre-release/06-AUDIT-EXECUTION-PLAN.md` | You're planning Phase A2.5+ or Phase B/C/D scoping. |
| 12 KB | `plans/CADENCE-OPERATING-STANDARD.md` | You need the role / working-style / product-standard discipline. |
| 11 KB | `plans/audit-2026-04-25-pre-release/01-RISK-REGISTER.md` | You're prioritizing risk by tier. |
| 11 KB | `plans/audit-2026-04-25-pre-release/02-STRUCTURAL-INVENTORY.md` | You need monolith line counts / concern enumeration. |
| 10 KB | `plans/audit-2026-04-25-pre-release/00-CURRENT-TRUTH.md` | You need the A0 evidence snapshot at HEAD. |

## Audit evidence files (size + load reason)

| Size | File | Load only if |
|------|------|--------------|
| ≈ 8 KB | `evidence/A2-3-activity-task-center-coverage.md` | Verifying Activity coverage on a long-running command. |
| ≈ 7 KB | `evidence/A2-4-unaudited-trust-flows.md` | Working on Stores publish / BatchEnrichUI / Publish-to-Both / AppShell auto-scan. |
| ≈ 6 KB | `evidence/A2-2-terminal-state-guard-sweep.md` | Working on a markCompleted callsite. |
| ≈ 5 KB | `evidence/A2-1-rust-code-trace.md` | Working on a Rust command's atomicity / cancel / progress contract. |
| ≈ 4 KB | `03-HARDCODED-DEBT.md` | You need a specific file's hardcode count. |
| ≈ 3 KB | `evidence/A2-0-premium-standards-addendum.md` | You need the standards lock (binding for all A2 + Phase B/C/D/E). |

## Audit baseline (preserved, generally don't load)

| Size | File | Load only if |
|------|------|--------------|
| 36 KB | `plans/audit-2026-04-21-beta-readiness/09-deep-runtime-ux-audit.md` | Investigating a per-surface UX finding from 2026-04-21 baseline. |
| 26 KB | `plans/audit-2026-04-21-beta-readiness/README.md` | You need the audit baseline overview. |
| 17 KB | `plans/audit-2026-04-21-beta-readiness/01-sync-coherence.md` | Investigating Sync architecture history. |
| 16 KB | `plans/audit-2026-04-21-beta-readiness/08-runtime-ux-audit.md` | Investigating a runtime UX finding. |
| Other ~10-15 KB files in audit-2026-04-21-beta-readiness/ | varies | Specific historical finding lookup. |
| 5.6 MB | `plans/audit-2026-04-21-beta-readiness/shots/` | Visual baseline reference (34 screenshots). |

## Archived files (do NOT load unless investigating archive)

| Size | File | Action |
|------|------|--------|
| 24 KB | `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` | Archived 2026-04-25; do not load for current truth |
| 12 KB | `plans/archive/superseded-2026-04-25/current-plan.md` | Archived 2026-04-25; do not load for current truth |
| varies | `plans/archive/v0.9.4/`, `v0.9.5/` | Historical; do not load for current truth |

## Stub files (≤ 1 KB; load = redirect)

| File | Notes |
|------|-------|
| `.context/TRUTH.md` | Redirect stub |
| `.context/ISSUES.md` | Redirect stub |

## Compact / authoritative (< 5 KB; safe to load)

| File | Always-load? |
|------|--------------|
| `plans/CADENCE-CURRENT-EXECUTION.md` | **YES** — read first every session |
| `plans/product-north-star.md` | When discussing vision / product strategy |
| `plans/ARCHITECTURE-PROPOSALS.md` | Pre-A2 reference; rarely needed |

## Anti-pattern: "load all of plans/"

`du -sh plans/` shows ~6.2 MB total (audit screenshots dominate). A naive "read all plans" would load 60+ KB of markdown plus 5.6 MB of images. The protocol is: load `CADENCE-CURRENT-EXECUTION.md` (~5 KB) and then grep / targeted-read on demand.

## Grep recipes for common needs

```bash
# Top 0.9.7 blockers:
grep -nA 2 "C-[0-9]" plans/CADENCE-CURRENT-EXECUTION.md

# Rewrite watchlist titles:
grep -nE "^### R-[0-9]+" plans/audit-2026-04-25-pre-release/05-REWRITE-WATCHLIST.md

# All A2 evidence file titles:
grep -lr "^# A2-" plans/audit-2026-04-25-pre-release/evidence/

# Per-flow trust contract:
grep -nA 12 "<flow-name>" plans/audit-2026-04-25-pre-release/04-TRUST-FLOW-MAP.md

# Specific markCompleted finding:
grep -nE "markCompleted|TIER-1" plans/audit-2026-04-25-pre-release/evidence/A2-2-terminal-state-guard-sweep.md
```
