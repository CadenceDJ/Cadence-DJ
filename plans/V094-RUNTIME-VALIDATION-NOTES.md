# v0.9.4 Runtime Validation Notes

**Date:** 2026-04-01
**Tester:** Nadim Ukani
**Library:** rekordbox 21,808 tracks + Serato 19,061 tracks (23,618 total across both)
**Monitors:** Viotek displays
**Build:** v0.9.4 dev build via `npx tauri dev`

---

## Test Results

### Test 1: App Launch — PASS
- App launched successfully after compilation
- Landed on Library Health (skipped onboarding — already completed)
- Sidebar loaded with all sections: Health, Library, Playlists, Perform, Sync, Community
- Library switcher showed: All Libraries 23,618 / rekordbox 21,808 / Serato 19,061
- v0.9.4 changelog banner visible at top
- Version display in status bar shows "v.9.4" not "v0.9.4" — leading zero stripped (minor)
- Changelog + feedback banners at top of every screen consume significant vertical space

### Test 2: Onboarding — SKIPPED (already completed)

### Test 3: Library Load — PASS
- All Tracks loaded 21,808 tracks
- Scrolling smooth, no lag
- Virtual rendering working correctly at scale

### Test 4: Health Scan + Activity — PASS
- Scan ran through all 6 phases with animated ring
- Activity icon appeared in top-right with amber pulse
- Activity dropdown showed running task with progress
- Final results: 70% score / "Needs Work"
  - Missing Files: 2,057
  - Sync Conflicts: 1,370
  - Missing Tags: 8,380
  - Duplicates: 3,714
  - Low Quality: 2,791
  - Unplayed in Software: 19,958
- Activity showed "Needs your attention" with "Review 41937 issues" button
- Sidebar counts populated correctly

### Test 5: Missing Tags Enrichment — PARTIAL PASS
- Drilldown loaded 3,163 tracks with filter pills (artist 1067, genre 1261, bpm 882, title 37)
- Provider dots visible (MB green, others gray)
- Enrichment ran on 3 selected tracks
- Progress bar showed "Processing 3 of 3"
- Results:
  - "Bel Mercy" matched to "Barbra Streisand / Duck Sauce" at 46% — WRONG MATCH
  - "&ME, Black Coffee - The Rapture Pt.III" — NO MATCH FOUND (famous track!)
  - "Accept 1 High-Confidence" button appeared for the wrong 46% match
- Clicking Apply failed: "Tag write failed" / "No such file or directory"
- Error toast appeared but was tiny and truncated

### Test 6: Waveform / Playback — FAIL
- Double-clicked "Dirty Cash (Money Talks)" by FAWSA
- Deck loaded with track info (title, artist, BPM 132.00, key 6A)
- **Waveform is BLANK on track load — only appears after play action (spacebar/play button)**
- Once play is triggered, waveform becomes visible with frequency coloring
- Zoom behavior also appears tied to the same issue
- Audio failed: "Could not load audio — unknown error" toast
- Audio root cause confirmed: convertFileSrc async failure, IPC fallback unreachable. Fix committed (c242b0f).
- **Waveform root cause: render lifecycle bug.** The static blit effect (WaveformRenderer.tsx:282) depends on [zoomCenter, playing] but NOT on offscreenCanvas. When offscreen renders asynchronously, the blit doesn't re-fire. The 60fps blit loop (line 290) only runs when playing=true, which is why waveform appears on play. This is a React effect dependency bug, not a canvas visibility/opacity issue.

**UPDATE (second runtime test):** Waveform renders on load after lifecycle fix (83c46a0). Audio playback working via IPC fallback. However, waveform quality is too blocky/chunky.

**UPDATE (third runtime test):** Waveform still chunky after COLOR_CHUNK reduction (c7381a9). New diagnosis: the chunky waveform is likely ANLZ data (~400-800 points from rekordbox) being displayed at full deck width. The FFT background upgrade (10K points) should replace it via `waveform_ready` event but may not be arriving. The blockiness is a DATA RESOLUTION problem, not just a renderer problem. Need to verify: does the waveform get smoother after a few seconds (FFT upgrade landing)? Or does it stay chunky (FFT upgrade failing)?

User asked: "how does Lexicon do it so fast and accurate?" — Lexicon likely reads rekordbox waveform data directly without re-analyzing, OR uses a different rendering approach that makes low-res data look smoother (interpolation, anti-aliasing, SVG paths instead of canvas).

### Test 7: Navigation + Beta Labels — PARTIAL PASS
- All panels loaded without crashes (error boundaries working)
- BetaNote banners visible on most panels but NOT visible on Music Stores
- Every panel has readability/layout/space issues (see notes below)
- Changelog + feedback banners consume vertical space on every screen, competing with actual content

### Test 8: Commander — PASS
- Cmd+K opened Commander palette
- Default list showed: All Tracks, Recently Added, AI Set Builder, Practice Mode, Library Health, Duplicates
- Navigation worked correctly

### Test 9: Backup Restore — NOT FORMALLY TESTED (TRUST-CRITICAL)
- Backup panel loaded, showed 7 rekordbox + 2 Serato backups
- Confirmation dialog was verified visually in code but NEVER runtime-tested
- This is a trust-critical surface — restore overwrites live library data
- Must be runtime-verified before beta ship: does the confirmation dialog actually appear? Does Cancel work? Does the backup path display correctly?

### Test 10: Light Theme — FAIL
- Settings panel only shows "Dark" as theme option
- No toggle/switcher to enable Light mode
- Light theme is unreachable by user

---

## Nadim's Direct Feedback (Verbatim Themes)

### Global Design Issues
- "text all over is too small. hard to read"
- "text colors are hard to read"
- "there is a lot of unused space in the screen"
- "people wouldn't know where to look or how to flow"
- "all windows/tabs etc need to use space well and be legible. be organized well and thought through properly"

### Display Quality
- On Viotek monitors, glass/background glare and blur treatment looks pixelated/noisy
- App should look HD, crisp, and premium across a wide range of displays
- Backgrounds, glass, blur, gradients, and glare effects should feel high-def and intentional

### Activity Panel
- "the health scan scanning library health 41937 review issues is too hard to read and repetitive"
- Text too small in Activity dropdown
- Redundant label + type name

### Health Overview
- "recommended repair order squares before and after analyze. hard to read not bright enough text too small"
- Card grid has too much unused space
- Card text (labels, descriptions, reasons, actions) too dim and small

### Missing Tags
- "the bar is ugly hard to read small text buttons don't make sense" (batch toolbar)
- Track titles appear to be raw filenames, not cleaned
- Artist column shows dashes for most tracks (expected but wastes space)
- Enrichment progress text too small
- Review cards too small and cramped

### Music Stores
- "would like the profile pics to work on all profile apis"
- "top 100 tracks should auto show on the screen prior to search"
- "redesigning the screens to pull the current info and kind of have our own version"
- "not just pulling the live site. redesigning the screens"
- Empty search state with huge empty area

### Set Builder
- "the emojis in boxes are a no no"
- "the categories don't make sense no one would like to make a set for opening then high energy then closing"
- "the point of setlist creation is to actually create a full setlist"
- "this needs to use AI for real"
- "should allow the user to type in what their vision is of the set, provide a few tracks they would like to include"

### Practice Mode
- "practice needs to where they can see the tracks and be able to practice the sets"
- "think of performance mode or how serato is with all tracks and playlists"
- "this is not a dj app to do live performances but they can truly test tracks together"
- Two empty search boxes = unusable

### USB Export
- "clunky doesn't make sense"
- "if this is a feature we want to have we need to make sure it exports like rekordbox but doesn't fuck up someone's drive and existing music/playlists/settings"
- Tons of unused space

### Library Sync
- Initial reaction was "it's not functional after scan?" — but it IS functional and more complete than expected
- Shows real data: 17,591 synced / 290 to RB / 2,636 to Serato / 106 playlist diffs / 3,293 missing
- Three working tabs (To rekordbox, To Serato, Playlists) with track-level preview
- "we need to make sure that this is also clear easy to read etc. this needs to be very well thought out"
- Sync is further along than most panels — needs design polish and safety messaging, not a rebuild

### Community
- "wtf is this page dude. it's ugly as fuck"
- "it needs to be cadence branded. it needs to be clean as fuck"
- "things that you would see when signing up for instagram, tiktok, etc."
- "flow buttons, organization, everything"
- Profile setup looks like a bare HTML form

### Backups
- "lots of unused space again. where is serato?"
- "i need this to be a main main main thing to be careful with, this is peoples data"
- Only 2 Serato backups vs 7 rekordbox — where are the rest?
- No obvious "Create Backup Now" button

### Preferences
- "I've had to save my preferred source every time. I click all and it reverts to rekordbox next launch"
- Start view always Library Health — should it start on Library instead?

### Naming
- "i don't like unplayed in software tab name. stale tracks was better and we can add a disclaimer in the screen what it means"

### Splash
- Splash didn't have the animated wave bar Cadence logo

### Reference
- "remember how we talked about CleanMyMac and how it's fluid and flows nicely"
- CleanMyMac is in /Applications/ — study its UI/UX patterns

---

## What Looked Premium
- Health scan animation with rotating ring and phase progression
- Activity Center concept (task grouped by state, badge behavior)
- Library table with 21,808 tracks and smooth scroll
- Camelot key coloring on tracks
- Health overview 3x2 card grid concept (repair-queue ordering is novel)
- Sidebar nav reorganization (Health → Library → Perform → Sync → Community)

## What Is Actually Broken (code bugs)
- Audio playback — asset protocol fallback was unreachable (fix committed, needs re-test)
- Enrichment apply — file path resolution produces "No such file or directory"
- Enrichment matching — `&` in artist names breaks MusicBrainz queries; scoring too permissive
- Light theme toggle missing from Settings
- Source preference doesn't persist across relaunches

## What Feels Broken Because of Design (not code bugs)
- Health overview cards too dim to read — functional data, invisible presentation
- Activity panel text redundant and small — correct data, bad display
- Missing Tags batch toolbar cramped — buttons work, layout doesn't
- Enrichment review cards too small — diff data is there, can't read it
- Error toasts tiny and truncated for critical operations

## What Felt Confusing
- Empty search box on Stores (no default content)
- Practice Mode (two empty search boxes)
- Set Builder energy categories with emojis
- Health overview cards too dim to read
- Activity panel text redundant and small
- Export layout clunky

## What Requires Runtime Re-Test After Fixes
- Audio playback (after fallback fix)
- Waveform visibility (after rendering fix)
- Enrichment apply (after path resolution fix)
- Light theme (after toggle fix)
- Source persistence (after preference fix)
- All panels after systemic design token overhaul
