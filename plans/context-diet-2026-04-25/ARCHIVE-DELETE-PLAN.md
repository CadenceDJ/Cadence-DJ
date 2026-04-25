# Archive / Delete Manifest (2026-04-25)

Every move + delete recorded with full justification. Reversible via git history.

## Archived (moved, not deleted)

| Date | Original path | New path | Size | Reason | Last touched | Recoverable via |
|------|---------------|----------|------|--------|--------------|-----------------|
| 2026-04-25 | `plans/current-plan.md` | `plans/archive/superseded-2026-04-25/current-plan.md` | 12 KB | "Two beta blockers" framing from 2026-04-21; pre-A2 understanding; CLAUDE.md no longer points here; active drift surface for any future agent grepping `plans/` for "current plan" | 2026-04-21 | `git log --diff-filter=R --follow plans/archive/superseded-2026-04-25/current-plan.md` |
| 2026-04-25 | `plans/SPRINT-BACKLOG.md` | `plans/archive/superseded-2026-04-25/SPRINT-BACKLOG.md` | 24 KB | P0/P1/P2 plan from the 2026-04-21 audit baseline; superseded by master-status sprint board + 01-RISK-REGISTER.md + 04-TRUST-FLOW-MAP.md; largest stale file in `plans/` root by size | 2026-04-21 | same |

**Both moves used `git mv`** so history follows the file. Original content fully preserved + accessible.

## Replaced in place with redirect stub

| File | Original size | Stub size | Reason for stub-not-archive |
|------|---------------|-----------|------------------------------|
| `.context/TRUTH.md` | 4 KB | <1 KB | Orient skill expects this path. Tooling chain stays intact. Original snapshot preserved in `/Users/nadim/Downloads/cadence-guidance-2026-04-25-060726.zip`. |
| `.context/ISSUES.md` | 4 KB | <1 KB | Same. |

The stub redirects future readers to the audit workspace. Net effect: `.context/` reads load <30 lines instead of 110.

## Deleted (junk; manifest-recorded but not preserved)

| Date | Path | Type | Reason |
|------|------|------|--------|
| 2026-04-25 | `plans/audit-2026-04-25-pre-release/raw/` | empty directory | Created by Phase A0 step but never used; clutters audit workspace listing |
| 2026-04-25 | `plans/.DS_Store` | macOS Finder artifact | Not project-meaningful; not git-tracked |

## Policy applied

| Class | Trigger |
|-------|---------|
| **Archive** | File has historical value but is stale as execution truth; large enough that discovery causes meaningful token waste; tooling does not depend on its specific path |
| **Stub-replace** | File is stale BUT tooling expects the path to exist (orient/handoff/etc.) |
| **Banner-only** | File is current-but-low-trust OR append-only history that judgment work depends on |
| **Delete** | File is generated junk, empty, or unreferenced artifact |
| **No-touch** | File is authoritative, evidence, append-only history, OR cross-project / global |

## Files explicitly NOT archived this pass (with reason)

- `PICKUP.md` — `handoff` skill writes here; banner-stamped is the right action.
- `.context/DECISIONS.md` — append-only history; "do not destroy evidence."
- `.context/VERIFY.md` — checklist starter; benign reference.
- All audit workspaces (`audit-2026-04-21-*`, `audit-2026-04-25-*`) — authoritative or preserved baselines.
- All global memory — out of scope per user instruction.

## Future archive convention

`plans/archive/superseded-YYYY-MM-DD/<original-relative-path>`

With manifest entry in this format:

```
| YYYY-MM-DD | <original path> | <new path> | <size> | <reason> | <last-touched> | <recovery method> |
```

## Counts

- **Files moved to archive this pass:** 2
- **Files replaced with stub this pass:** 2
- **Files deleted this pass:** 2 (1 empty dir + 1 macOS junk file)
- **Files banner-only (kept from prior pass):** 5
- **Files no-touch (authoritative):** ≈ 12 project + 1 global CLAUDE.md
- **Global memory files touched:** 0
- **Total token-waste reduction in `plans/` root:** ~36 KB stale content moved out of discovery surface
- **Total token-waste reduction in `.context/`:** ~7 KB → ~2 KB (stub replacement)
