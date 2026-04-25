# Archive Manifest (2026-04-25)

## Files moved to archive in this hygiene pass

**None.**

## Rationale

The hygiene plan elected banner-only over archive-move because:

1. **Tooling chain preservation.** `orient`, `handoff`, `pickup`, and other session skills expect files at known paths (e.g., `PICKUP.md`, `.context/TRUTH.md`). Archiving them would force every future session to re-discover redirection through error.
2. **Append-only intent.** `.context/DECISIONS.md` is append-only by design. Archiving would violate that.
3. **Banner achieves the goal.** A banner-stamped stale file is read just like an archive-stamped file by any future agent: they see "STALE / LOW-TRUST" + redirect at the top before reading anything else.
4. **No file is uniquely mis-located.** The 8 banner-targeted files are in their correct repo positions; their staleness is a content issue, not a path issue.

## Pre-existing archives (preserved, not touched)

| Location | Contents |
|----------|----------|
| `plans/archive/v0.9.4/` | Historical 0.9.4-cycle docs |
| `plans/archive/v0.9.5/` | Historical 0.9.5-cycle docs |
| `plans/archive/README.md` | Index of historical archives |
| `/Users/nadim/.claude/projects/-Users-nadim/memory/archive/` | 19 historical memory files (cross-project) |

These are out-of-scope for this hygiene pass (already correctly archived).

## Snapshot reference

`/Users/nadim/Downloads/cadence-guidance-2026-04-25-060726.zip` (5.8 MB, 260 files) — point-in-time snapshot of all guidance directories built at the start of this hygiene work. Reference only; not synced.

## If a future hygiene pass DOES archive

For a future pass that needs to physically archive a stale file, the convention is:

```
plans/archive/superseded-YYYY-MM-DD/<original-relative-path>
```

With an entry in this manifest:

```
| YYYY-MM-DD | <original path> | <new path> | <reason> | <last-touched-date> | <hash> |
```

That convention is **not used in this pass**.

## Counts

- **Files archived this pass:** 0
- **Files banner-stamped this pass:** 8
- **Files no-touch (already authoritative):** 7 project + 1 global CLAUDE.md
- **Files no-touch (cross-project / out-of-scope):** 71 global memory + 5 project prompt templates
- **Files deleted:** 0
- **Files rewritten:** 0
