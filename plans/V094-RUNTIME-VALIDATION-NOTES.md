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

## Session 2 Findings (2026-04-01)

### Waveform — ANLZ never loaded (path mismatch)
- `load_anlz_waveform` used `.to_lowercase()` instead of `normalize_path()` for track matching
- Frontend sends normalized paths (lowered, decoded, no `file://localhost`), RB cache has raw `FolderPath`
- ANLZ lookup failed for ALL library tracks — every track fell through to FFT
- Users saw empty/loading → FFT (if it completed) or nothing (if FFT was dropped by concurrency limiter)
- FIXED: now uses `normalize_path()` for consistent comparison
- ANLZ resolution bumped from 1200 → up to 4000 points

### Waveform — Active track FFT dropped
- Concurrency limiter (MAX_CONCURRENT_FFT=2) used DROP pattern — silently skipped FFTs when 2 were running
- No priority for the active track — the selected track could be dropped as easily as stale tracks
- FIXED: active track bypasses concurrency limit; background tracks use race-free CAS

### Waveform — Zoom disappears
- Static blit effect deps missing `zoom` — when zoom changes, canvas clears but blit never re-fires
- FIXED: added `zoom` to static blit effect deps

### Playlist sidebar — Collapsible source sections
- When `activeLib === "all"`, playlists are now shown as two independently collapsible source sections (rekordbox / Serato) instead of one flat concatenated list
- Each section has a prominent toggle header with source dot, name, count, and caret
- Serato playlists are now reachable without scrolling past all rekordbox playlists
- "New Playlist" / "New Smart Playlist" actions moved to compact `+` / `✦` buttons in the Playlists header row — removed redundant bottom buttons
- Single-source mode (activeLib = "rekordbox" or "serato") unchanged
- Folder/crate nesting preserved within each section

### Source preference persistence fix
- Prefs were initialized as DEFAULT_PREFS (importSource: "none") then loaded async in useEffect
- AppShell's useState initializer read prefs.importSource on first render — before async load completed
- Result: activeLib defaulted to "rekordbox" regardless of saved preference
- FIXED: prefs now loaded synchronously from localStorage in the useState initializer of App.tsx

### Light theme toggle re-enabled
- Light + Auto options were hidden in SettingsPanel with a comment about visual inconsistencies
- 688 light-theme CSS rules already exist across 29 files — the theme is extensively built
- Re-enabled by uncommenting the options; updated "Known Issues" note to mention minor inconsistencies

### Playlist sidebar — RUNTIME VALIDATED & CLOSED
- Source tabs [All | rekordbox | Serato] in All Libraries mode: "All" default shows both trees with inline source headers; rekordbox/Serato tabs show single source
- Tab switching: pass. Tab persistence across navigation: pass. Default "All" matches user intent.
- Single-source mode regression: pass (no tabs, flat tree)
- "My Playlists" label replaces "Cadence": pass
- "New" dropdown: fixed overflow clipping (root cause: dropdown was inside `overflow-y: auto` sidebar; moved to AppShell level with fixed positioning). Runtime-verified working.
- Dismiss handler hardened (clearTimeout in cleanup) for reliability
- Auto-scroll to newly created playlist via targeted `data-playlist-id` selector: runtime-verified
- Inline create + rename flow: stays on current view, no unwanted navigation: pass
- Empty playlist state improved: "Drag tracks here or right-click tracks to add them"
- UNKNOWN rekordbox folder: pre-existing issue, not related to this work
- **STATUS: Closed for now. No further work in this pass.**

### Enrichment matching — Phase 1 trust hardening
- **46% contradiction resolved**: The bad "Bel Mercy"→"Barbra Streisand" match came through the **website API fallback** path (`analyzeTrack`→`${API_BASE}/metadata/analyze`), NOT the Rust-side MusicBrainz threshold. The website API has its own scoring system with no local minimum threshold. Rust-side MusicBrainz threshold (0.7) was never the cause.
- **Lucene escaping**: `&` and other Lucene special characters were not escaped in MusicBrainz queries. "&ME" searches would fail silently. Fixed with `escape_lucene()` helper.
- **Website API trust filter**: Added conservative 60% threshold to suppress obviously wrong fallback matches. This is a pragmatic trust gate, not a proven scoring boundary — may need tuning based on runtime evidence. Filtered results log to dev console for diagnosis.
- **Path-aware instrumentation**: Dev-mode console logs now distinguish `[enrich] BATCH:` (Rust providers) vs `[enrich] FALLBACK:` (website API) vs `[enrich-fallback] filtered:` (suppressed). This makes runtime diagnosis of which system produced which result unambiguous.
- **Beatport comma-retry**: Option A (zero candidates only) proved too narrow. Widened to Option B (retry on no accepted match). Retry is now working correctly.
- **Provider-path instrumentation**: Structured diagnostic logging at 10 decision points (`[enrich][T=filename]` prefix, key=value format). Resolved the comma-variant mystery definitively.
- **Comma-variant diagnosis RESOLVED**: Full trace for `&ME, Black Coffee – The Rapture Pt.III.wav`:
  - `raw_artist=""` — artist field is empty
  - `raw_title="&ME, Black Coffee – The Rapture Pt.III"` — full artist+collab+title collapsed into title
  - AcoustID did not recover an artist
  - Beatport primary search: 5 candidates returned, all scored below 0.7 (empty artist kills score)
  - Beatport comma-normalized retry: also ran, also no accepted match (same scoring issue)
  - MusicBrainz: attempted, no accepted match
  - Batch result: 0 matches, fallback_reason=no_batch_matches
  - Website API fallback: ran, filtered by 60% trust gate
  - **Root cause: malformed metadata (empty artist, collapsed title), NOT a retry/query/threshold bug**
  - **Ruled out**: Beatport skip, retry not firing, MusicBrainz skip, Lucene escaping, comma normalization
- **Enrichment diagnostics/query lane: CLOSED.** Retry is working. The remaining gap is enrichment intelligence (artist/title recovery from collapsed metadata), which is a separate class of problem.
- **Phase 2 deferred**: Scoring weight tuning (remove +0.1 baseline, adjust thresholds, retune UI confidence tiers) deferred until Phase 1 is runtime-verified.
- **Future enrichment scope**: Missing Tags should eventually support title correction and album art, not just basic metadata fields. This is a separate product expansion, not part of this query-quality patch.
- **UX note**: Filtered fallback results are silently omitted (track shows as "no match"). This is intentional — showing a 46% wrong match is worse than showing nothing. The batch path already shows "no match" for tracks that don't match, so this is consistent behavior.

### Malformed metadata recovery (1h) — FIRST PASS COMPLETE
- Derived search-input splitting for collapsed artist/title metadata: RUNTIME VERIFIED
- Known failing case `&ME, Black Coffee – The Rapture Pt.III` (empty artist, collapsed title): now matches at 97% confidence
- Heuristic: split on first spaced dash separator (en-dash, hyphen, em-dash) when artist is empty
- This is search-input recovery, not authoritative metadata reconstruction — no stored tags rewritten
- Unit tests: 2 positive (en-dash, hyphen, em-dash splits) + 2 negative (no separator, too-short sides, unsupported patterns)
- Tracks with populated artist fields: unaffected (split only runs when artist is empty)
- **Status: First pass complete and closed. Broader Missing Tags trust/enrichment work remains open for future tasks.**

### Waveform — INTENTIONALLY PAUSED
All 5 fixes committed. Waveform is improved but not yet fully premium. Runtime verification still needed. Parked to focus on other functional blockers (light theme, source persistence, enrichment quality). Will revisit after those are resolved.

### Enrichment — File path resolution
- `batch_write_tags_inner` received `file://localhost/...` URLs but passed them to `std::fs::canonicalize()` which expected filesystem paths
- FIXED: added `decode_file_url()` to strip URL scheme + percent-decode before filesystem operations

### Notifications — Click-through works but UX unclear
- Routing IS wired: `handleReview` → `onNavigate(reviewTarget)` → `setView`
- But badge click only opens dropdown; user must find "Review →" button
- After Review click, task moves to completed — no way to re-navigate
- This is a UX clarity issue, not a code bug

### Missing Tags — UI hierarchy still weak
- Layout needs stronger structure and clearer hierarchy
- Product-flow + visual design issue

### Enrichment — Should include artwork
- `artwork_url`, `store_url`, `preview_url` exist in TrackResult interface but hardcoded to ""
- Need to pass from provider responses + display in review cards

## What Requires Runtime Re-Test After Fixes
- Audio playback (after fallback fix)
- Waveform: instant ANLZ on track load, FFT upgrade within seconds, zoom works
- Enrichment apply (after path resolution fix) — "No such file or directory" should be gone
- Light theme (after toggle fix)
- Source persistence (after preference fix)
- All panels after systemic design token overhaul
