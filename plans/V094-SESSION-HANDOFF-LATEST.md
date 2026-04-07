# v0.9.4 Session Handoff — 2026-04-06 (51 commits)

## Repo: `main` @ `328a288` | Clean | TS clean | 0 vulns | 61 Rust tests pass

## Session (51 commits grouped by impact)

### Critical Bug Fix
- **Preload fallback** — sidebar showed 0 counts when splash was skipped (HMR, dev tour). Added fallback useEffect that calls preloadAll() when splash doesn't render.

### Trust Fixes (most important for beta)
- Backup restore: removed false "saved first" claim → honest "cannot be undone" warning
- Set Builder energy arc: labeled "preview" — computed but not used in scoring
- Set Builder BetaNote: removed false "energy" claim, now says "BPM, key, and genre"
- Duplicate detection: header shows "matched by title, artist, BPM" methodology
- Sync BetaNote: added "Close DJ software before syncing" safety warning

### Display Quality
- **All blur(40px) eliminated** — tokenized to var(--blur-dialog, 20px) across 13 files
- **All blur(20px) tokenized** — 15 instances converted to var(--blur-dialog, 20px)
- **Orb gradients** — 2-stop → 5-stop for smoother ambient glow without banding
- **Orb filter:blur removed** — radial-gradient provides soft edge natively
- **Premium checkboxes** — global gradient style with CSS checkmark (16 instances)
- Blur tokens: --blur: 12px (standard), --blur-dialog: 20px (overlays)

### Readability (91% sub-12px reduction)
- 443→38 documented sub-12px declarations, type scale tokens, opacity floor

### Hierarchy + Flow
- Health hero numbers (24px), nav indicator, content widths (900-1100px)
- Health count refresh after fixes, empty state "Next →" guidance
- Done states for Sync/Export/Organize, first-run Health nudge at 6s
- Practice smart suggestions, Beatport genre chips, Enrich from Library
- Deck auto-collapse, What's New hidden for first-time users
- Sparse panels centered (Set Builder, Practice)

### Documentation
- CLAUDE.md + Operating Standard: persistent tool audit, autonomous execution, anti-drift rules
- Architecture proposals (5, deferred), beta tester guide, design decisions

## Human-Only Gates
1. Audio playback: spacebar → sound
2. Backup restore: click → dialog → cancel

## Known Remaining Items
- Background glows still may look pixelated on non-retina (blur reduced, gradients smoothed, but needs hardware verification)
- Community panel structurally basic (acceptable for beta with label)
- Architecture debt documented in plans/ARCHITECTURE-PROPOSALS.md

## Resume: `Read plans/V094-SESSION-HANDOFF-LATEST.md`
