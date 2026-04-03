# Cadence v0.9.4 — Quick Resume

**Last updated:** 2026-04-02
**Branch:** `main` at `f781a6a`
**Build:** Clean (TS + Cargo). 61 tests pass.

## Current Truth (One Glance)

| Area | Status |
|------|--------|
| Enrichment quality | ✓ Phase 1 closed. Lucene fix, trust filter, comma retry, artist/title split, artwork plumbing. |
| Sidebar/playlists | ✓ Runtime-verified. Source tabs, My Playlists, New dropdown. |
| Settings | ✓ Light toggle + source persistence fixed. |
| Waveform | ⏸ Paused. 5 fixes committed, improved not premium. |
| Light theme | ⏸ Paused. Toggle works, readability still weak. |
| Missing Tags UI | ✓ Dark mode hierarchy improved. Light mode weak. |
| Backups | ✓ Create Backup Now button. |
| Community | Improved (inline prompt), still generic. |
| Stores | Genre suggestions added. |
| Splash | ✓ Animated wave bars. |
| Naming | ✓ Stale Tracks rename done. |
| Safety | ✓ Export + Sync messaging improved. |
| Display quality | ✓ Subpixel borders + backdrop-filter cleanup. |

## Active Remaining
1. **Missing Tags richer correction** — title cleanup + album art display
2. Community branded refinement
3. Library table typography
4. Stores full browsable content

## Paused
- Waveform premium quality
- Light theme readability
- Phase 2 enrichment scoring

## Next Task
**Missing Tags richer correction surface.** Enrichment backend has artist/title splitting + Beatport artwork URLs. Connect into richer review experience.

## First Prompt
```
cadence-rust-resume-0403
```
(Full prompt in plans/V094-SESSION-HANDOFF-LATEST.md)
