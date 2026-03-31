# Cadence — Pending Tasks & Ideas

## PRIORITY: Waveform v3 Rewrite (#72)
Complete waveform rewrite to match Lexicon quality:
1. Increase analysis resolution from 3200 to 10,000+ data points (raw audio peaks)
2. Render actual audio peaks/transients — not smoothed envelopes
3. Vertically separate frequency bands — bass at center/bottom, mid in middle, high at top
4. Brighter, more saturated colors with clear band separation (green/yellow/red)
5. Overview strip as separate thin energy line above main waveform
6. Hot cue button row (1-8) below waveform
7. Individual drum hits visible as sharp spikes
8. Smooth 60fps playback with pre-rendered offscreen canvas approach

## Set Builder v2 (#71)
- Click any track to preview audio (10s from the drop)
- Drag tracks to reorder with live compatibility recalculation
- Click transition badge to swap — shows alternatives sorted by compatibility
- Mini waveform preview per track showing energy shape
- Energy arc visualization showing the set's energy flow as a visual curve
- "Regenerate from here" — rebuild from any point
- Better visual design — cards instead of flat list
- Filter by BPM range, genre, energy level before building
- Actually use AI if possible (Claude API for set suggestions?)
- Transition labels now show key names (fixed in this session)

## Community UI Redesign
- Needs to feel like Instagram — visual-first, beautiful
- Current form-heavy layout is ugly
- Profile preview card needs to be the hero element
- Feed should show rich content cards, not plain lists
- Genre tags need more visual personality

## Missing Tags Not Finding Matches
- Enrichment/search returning no results for some tracks
- Need to investigate the MusicBrainz/AcoustID query pipeline
- May need better title cleaning or fuzzy matching

## Practice Mode — More Advanced
- Current version is too basic (just two slots + compatibility score)
- Need: actual audio playback of both tracks simultaneously
- Visual transition guidance overlay
- Mix point detection based on energy analysis
- Beatgrid alignment visualization
- Volume/EQ crossfade simulation

## Other Ideas Not Yet Built
- New Release Feed — aggregated from Beatport/Bandcamp based on taste
- Stem Preview — isolate vocals/drums/bass from any track
- DJ Brand Kit — auto-generate social media assets
- Track Trading — facilitate legitimate sharing between DJs
- Terms of Service + Privacy Policy pages on cadencedj.com
- Content moderation admin panel
- Rate limiting on social API endpoints
- Onboarding flow further polish

## Bugs Fixed This Session
- Cmd overlay blocking screenshots (fixed: 1.5s hold, cancelled by any other key)
- Double-click editing tags instead of loading deck (fixed: Alt+double-click for edit)
- Set Builder "JUMP (99)" labels (fixed: musical key parser added)
- Waveform performance during playback (fixed: pre-rendered offscreen canvas blit)
