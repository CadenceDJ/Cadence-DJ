# Cadence — Current Plan

**Version target:** v0.9.4 beta
**Last updated:** 2026-04-06 (DJ-ready audit reconciliation)

## What v0.9.4 Is
The beta-candidate build for a major DJ tester. Every surface must earn trust in the first 60 seconds. Incomplete areas honestly labeled. Activity Center in scope.

## Current Priority Queue (re-ranked from reconciled truth)

### Tier 1 — Runtime-Verify or Die (blocks DJ trust)
1. **Waveform runtime verification** — 5 fixes committed, zero verified. Core DJ feature.
2. **Audio playback re-test** — IPC fallback fix committed (c242b0f). Can't preview = useless.
3. **Backup restore runtime test** — NEVER tested. Trust-critical. Overwrites live data.
4. **Enrichment tag-write edge cases** — One observed failure. Apply must work.

### Tier 2 — First-Use Credibility (what the DJ notices in session 1)
5. **Text size / readability pass** — Nadim's #1 feedback. Hardcoded 9-13px across panels.
6. **Set Builder track removal** — Can't remove tracks from generated set. Feels broken.
7. **Vite security patch** — npm audit fix. High severity.

### Tier 3 — Polish (improves daily-driver quality)
8. **Command palette discoverability** — One-time toast for Cmd+K.
9. **Health card + Missing Tags readability** — Cards too dim, toolbar cramped.
10. **Community profile branding** — Improved but still generic.

### Tier 4 — Acceptable Beta Limitations
- Practice Mode "Early Preview" — honest label, functional crossfader
- Set Builder "Early Preview" — no seed tracks, no AI vision
- Light theme — enabled but washed on some surfaces
- Stores — enrichment works, no browsable charts
- Waveform premium quality — improved, not Lexicon-quality

## What's Confirmed Complete (25+ commits)
See plans/V094-SESSION-HANDOFF-LATEST.md for full list.

## Runtime Verification Required (human action)
- [ ] `npx tauri dev` with real 23K track library
- [ ] Waveform: instant render on track select, zoom works, FFT upgrade lands
- [ ] Audio: spacebar plays selected track
- [ ] Backup restore: Create → modify → Restore → verify original state
- [ ] Enrichment apply: select 5 tracks → enrich → apply → verify tags on disk
- [ ] All panels readable on non-retina display
- [ ] Full walkthrough: launch → library → scan → enrich → set build → export

## Planning Model
Grouped root problems, NOT flat task lists. See V094-MASTER-FIX-PLAN.md.
