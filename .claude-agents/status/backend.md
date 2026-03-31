# Backend Status — Task 2.3

**Agent:** backend (cadence:1.3)
**Status:** COMPLETE
**Date:** 2026-03-27

---

## Task 2.3: Expand Sync Conflicts Resolvable Fields

**Problem:** The orchestrator report said only title/BPM were resolvable. Investigation revealed:

- **Backend resolve (`resolve_sync_field_rb`)**: Already supports all 5 fields — title, bpm, artist, key, genre — with proper FK lookups via `ensure_rb_lookup_param`. No changes needed here.
- **Conflict detection (`get_sync_conflicts_detailed_inner`)**: Was comparing title, artist, bpm, and key — but **missing genre**. This was the actual gap.

**Fix:** Added genre comparison to `sync_commands.rs:114`:
```rust
if !rb.4.is_empty() && !sr.genre.is_empty() && rb.4.trim() != sr.genre.trim() {
    conflicts.push(FieldConflict { field: "genre".into(), rb_value: rb.4.clone(), sr_value: sr.genre.clone() });
}
```

### Files Changed

- `src-tauri/src/core/sync_commands.rs` — Added genre field comparison in `get_sync_conflicts_detailed_inner()` (1 block, 3 lines)

### Field Support Summary

| Field | Detection | Resolve (RB) | Resolve (Serato) |
|-------|-----------|-------------|-----------------|
| title | Yes | Yes (direct) | Not supported (returns Err) |
| bpm | Yes | Yes (×100 conversion) | Not supported (returns Err) |
| artist | Yes | Yes (FK lookup) | Not supported (returns Err) |
| key | Yes | Yes (FK lookup) | Not supported (returns Err) |
| genre | **Yes (NEW)** | Yes (FK lookup) | Not supported (returns Err) |

### Frontend Note

The frontend Sync Conflicts drilldown needs to render resolve buttons for artist, key, and genre fields — not just title/BPM. The backend data already includes these conflicts (artist/key were already detected, genre is now added). The frontend agent should verify that `SyncConflictsPanel` renders action buttons for all conflict fields, not just a hardcoded subset.

---

## Verification

- `cargo check` — clean (0 errors)
- `cargo test` — 38 passed, 0 failed

## Next Task

QA: Verify all Phase 2 changes together.
