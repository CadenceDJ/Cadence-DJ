# Cadence — Current Plan

**Version target:** v0.9.4 beta
**Last updated:** 2026-04-06 (43 commits this session)

## What v0.9.4 Is
Beta-candidate build for a real DJ tester. Must earn trust in the first 60 seconds. Incomplete areas honestly labeled. No misleading UI claims.

## Current State
- 43 session commits: readability, hierarchy, flow, features, trust fixes, design
- TypeScript clean, 61 Rust tests pass, 0 npm vulnerabilities
- All UI trust claims verified honest (restore, energy arc, duplicate methodology)
- Dev auto-tour working (VITE_DEV_TOUR=1)

## Known Honest Limitations (beta-labeled)
- Set Builder: energy arc computed but not used in scoring (labeled "preview")
- Practice Mode: functional crossfader + scoring, no waveforms/effects (labeled "Early Preview")
- Duplicate detection: metadata-based, not audio fingerprint (shown in UI)
- Backup restore: no pre-restore snapshot (honest warning in UI)
- Community: profile CRUD works, discover tabs empty (expected for new beta)

## Remaining Beta Gates

### Human-only (unavoidable)
1. Audio playback: load track → spacebar → confirm sound
2. Backup restore: click Restore → confirm dialog → Cancel

### Functional depth questions (should investigate further)
3. Does enrichment tag writing produce correct results on real tracks?
4. Does sync produce correct database entries in rekordbox/Serato?
5. Does USB export produce CDJ-compatible structure?

### Design quality (ongoing)
6. Background glow/glass quality — orb blur removed, need runtime verification
7. Checkbox styling — premium CSS added globally, need runtime verification
8. Overall HD/retina/non-retina robustness

## Priority (grouped by root problem)

### Trust (highest priority)
- Verify no more misleading UI claims exist
- Verify destructive operations have honest warnings

### Functional depth
- Verify critical backend operations produce correct output
- Investigate any remaining edge cases in sync/enrichment/export

### Visual quality
- Verify design improvements render correctly at runtime
- Address remaining glass/glow pixelation

### Architecture (post-beta)
- See plans/ARCHITECTURE-PROPOSALS.md (5 proposals, all deferred)
