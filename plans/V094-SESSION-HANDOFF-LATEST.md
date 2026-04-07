# v0.9.4 Session Handoff — 2026-04-06 (54 commits)

## Repo: `main` @ `cff95a1` | Clean | TS 0 errors | 0 vulns | 61 Rust tests pass

## What Changed (54 commits)

### Design System Tokenization (highest-impact systemic work)
- **470 rgba() brand colors** → `rgba(var(--accent-*-rgb), opacity)` across 24 files
- **36 hex brand colors** → `var(--accent-*)` references across 15 files
- **All blur values** → tokenized: `--blur: 12px`, `--blur-dialog: 20px`
- **RGB token variants** added: `--accent-orange-rgb`, `--accent-pink-rgb`, `--accent-purple-rgb`, etc.
- Remaining: 103 hex colors in linear-gradient() (complex, deferred)

### Display Quality
- All `blur(40px)` eliminated → max 20px via tokens
- Orb gradients: 2-stop → 5-stop for smoother rendering
- Orb `filter:blur` removed — radial-gradient provides native soft edge
- Premium checkboxes (global gradient style)

### Trust Fixes
- Backup restore: removed false "saved first" → honest "cannot be undone" warning
- Set Builder energy arc: labeled "preview" — computed but unused in scoring
- Set Builder BetaNote: removed false "energy" claim
- Duplicate header: shows "matched by title, artist, BPM" methodology
- Sync: "Close DJ software before syncing" safety warning

### Critical Bug Fix
- Sidebar showed 0 counts when splash was skipped (HMR/dev tour) → preload fallback added

### Readability (91% sub-12px reduction)
- 443→38 documented sub-12px, type scale tokens, opacity floor

### Flow/Features
- Health count refresh after fixes, empty state "Next →" guidance
- Done states with next-step hints for Sync/Export/Organize
- Practice smart suggestions, Beatport genre chips, Enrich from Library
- Set Builder track removal, deck auto-collapse, Cmd+K hint, Health nudge
- What's New hidden for first-time users, version stamp

### Brain Files Updated
- CLAUDE.md: tool audit, autonomous execution, anti-drift rules
- Operating Standard: panel functionality standard, human testing reduction
- Design decisions, architecture proposals (5, deferred), beta tester guide

## Human-Only Gates
1. Audio playback: spacebar → sound
2. Backup restore: click Restore → dialog → cancel

## Known Honest Limitations
- Energy arc: preview only (computed, not used in scoring)
- Duplicates: metadata-based, not audio fingerprint
- Backup restore: no pre-restore snapshot (honest warning)
- Practice: functional but no waveforms/effects ("Early Preview")
- Community: profile CRUD works, discover empty (expected for new beta)
- 103 hex colors in gradients not yet tokenized
- Glows may still need quality improvement on non-retina (blur reduced, needs hardware verification)
