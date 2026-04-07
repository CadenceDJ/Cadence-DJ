# Cadence v0.9.4 — Current State

Last updated: 2026-04-06 (68 commits on main, 6 this evening session)

## What v0.9.4 Is
Beta-candidate build for real DJ testers. Must earn trust in the first 60 seconds. Incomplete areas honestly labeled. No misleading claims.

## Build Status
- TypeScript: clean (0 errors)
- Rust: compiles with warnings only (no failures)
- npm audit: 0 vulnerabilities
- Smoke test: 16/16 pass on real 41K-track library
- Analysis DB: 23,976 tracks analyzed, 46,865 health issues across 7 categories

## What Is Runtime-Proven
- Library table renders 23K+ tracks with sort, filter, search, context menu
- Health Overview renders with populated data (70% score, 6 colored cards)
- Sidebar health counts populate correctly from persisted analysis
- Audio playback works (human-verified)
- All 16 smoke test functions return real data from real library
- All 5 health drilldown data pipelines return real track data
- Duplicate detection returns 2,508 clusters from 41K tracks

## What Is Code-Complete But Not Runtime-Verified
- Health drilldown track lists (data returns proven, frontend rendering not seen)
- Backup restore confirmation dialog (code-verified: modal + Cancel + honest warning)
- Waveform error → retry state (code exists: loading → 30s timeout → error + retry button)
- Provider availability indicators (MB/BP/DC/AID dots + "Connect more" hint)
- Enrichment fallback messaging ("Sign in to unlock additional providers")
- Sync conflict 3-layer confirmation (frontend modal + backend auto-backup + BetaNote)
- All ambient/glow/surface changes from evening session

## Human-Gated Verification
These require manual interaction — no non-human path exists:
1. Backup restore: click Restore → confirm dialog appears → Cancel works
2. Waveform on uncached track: load track without ANLZ cache → see error/retry
3. MusicBrainz enrichment e2e: select tracks → enrich → confirm real metadata returns
4. Sync execution: run actual sync between rekordbox/Serato (destructive, optional)

## Known Honest Limitations (all beta-labeled with BetaNote)
- Set Builder: energy arc is preview only (not used in scoring)
- Practice Mode: early preview (no waveforms/effects)
- Duplicate detection: metadata-based, not audio fingerprint
- Backup restore: no pre-restore snapshot (honest warning)
- Community: profile works, discover empty (expected for new beta)
- Low Quality: identified by bitrate, no batch upgrade yet
- Stores: requires Beatport account
- Export: test with hardware before live set
- Sync: beta feature, always back up first
- Sync Conflicts: writes to both RB and Serato, back up first

## Deferred Items (Not For Beta)
- Health Overview / Library Health IA merge (proposal only)
- Architecture proposals (5): typed API, component extraction, CSS tokens, test infra, shared components
- Light theme polish
- 103 hex brand colors in linear-gradient() not yet tokenized
- Community panel redesign
- Smart Playlists + Set Role Intelligence

## Evening Session Changes (6 commits)
1. Fixed hexToRgb color bug — 4/6 health cards were rendering gray
2. Cleaned ~40 em-dash noise from library table
3. Removed ~20 pixelated colored glow halos across app
4. Removed all circular ambient orb backgrounds — flat dark base
5. Strengthened glass material, borders, sidebar, topbar, table rows for proper depth
6. Added 4 trust BetaNote labels to health drilldowns
7. Expanded smoke test to 16 functions (all drilldown data pipelines)
8. Used glass shadow tokens consistently across health surfaces
