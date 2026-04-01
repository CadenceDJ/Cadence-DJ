# Backend Status — B7 Stale Tracks date_added Fix

**Agent:** backend (cadence:1.3)
**Status:** COMPLETE → WAIT
**Date:** 2026-04-01

---

## Task: B7 — Fix Serato date_added handling in get_stale_tracks

**Problem:** `get_stale_tracks()` in lib.rs:1572 treated tracks with `None` date_added as old (`None => true`). Serato-only tracks have no date_added extracted from the binary DB, so all unplayed Serato tracks were incorrectly classified as stale regardless of when they were actually added.

**Fix:** Changed `None => true` to `None => false` at lib.rs:1572. Tracks with unknown date_added are now excluded from the stale list — staleness cannot be determined without a date.

### Files Changed

- `src-tauri/src/lib.rs` — `get_stale_tracks()` line 1572: `None => false`

### Verification

- `cargo check` — clean (28 pre-existing warnings, 0 errors)
- `cargo test` — 56 passed, 0 failed
- Not yet committed (awaiting orchestrator commit instruction)
