# v0.9.4 Master Fix Plan

**Created:** 2026-04-01
**Sources:** 8-agent deep audit, runtime validation notes, display quality assessment, product direction
**Planning model:** Grouped root problems, not flat task list
**Beta product direction:** Activity Center is in v0.9.4 scope. It is wired to 8/8 workflows and should be a visible, functional part of the beta experience. Its UX (text, labels, readability) is part of Root Problem 2 and needs attention alongside the systemic design pass.

---

## Consolidated Truth

### What the deep audits found
- Engineering foundation is solid: 119 Tauri commands, virtual scrolling works, Activity wired 8/8
- All previously-identified critical/high audit items (C1-C3, H1-H9) were resolved
- Design system tokens exist but values are too conservative (too dim, too small, too blurry)
- Backend lib.rs at 5549 lines is sustainable but monolithic
- HealthPanel extraction reduced it from 2939 → 2464 lines

### What runtime validation found
- App launches, loads 23K tracks fast, scan works, Activity works, Commander works
- Audio playback broken (asset protocol fallback was missing — fix committed, needs re-test)
- Waveform barely visible (canvas rendering issue)
- Enrichment matching quality poor (wrong matches, famous tracks not found, path resolution broken)
- Light theme unreachable (toggle missing)
- Source preference doesn't persist
- EVERY panel has text too small, contrast too weak, space wasted, hierarchy unclear
- Display-quality issues on non-retina monitors (blur stacking, subpixel artifacts)

### What Nadim's notes say
- The app feels engineered but not designed
- Text is universally too small and too dim
- Space is universally wasted
- Users wouldn't know where to look or how to flow
- Several panels need concept-level redesigns (Set Builder, Practice, Community, Stores)
- Backups handling is safety-critical and needs more care
- CleanMyMac is the UX reference for flow and organization
- Viotek monitors expose visual quality issues that retina screens hide

### Where they agree
All three sources agree: the engineering foundation works (launch, scan, Activity, virtual scroll, Commander) but the product has two distinct classes of problems:
1. **Functional blockers** — code bugs where features don't work (audio, path resolution, enrichment matching, preferences persistence). These are separate from the design system.
2. **Systemic design inadequacy** — the design system tokens (text sizes, opacities, blur values, space constraints) are the dominant root cause of the readability/display/space problems visible across every panel. This is a design-system-level fix, not a panel-by-panel fix.

### Where they conflict
- Deep audit said Library virtual rendering was missing — runtime proved it already exists and works at 21K tracks. Audit was wrong on this specific point.
- Deep audit rated several panels 7/10 — runtime testing showed them much weaker in actual use.

---

## Master Root Problem Model

### 1. Functional Blockers
Things that don't work correctly and must be fixed before beta.

**1a. Audio playback** — asset protocol fallback fix committed, needs runtime re-test
**1b. Waveform rendering fidelity** — waveform renders on load but looks chunky/blocky. TWO causes identified:

**Cause A (renderer): COLOR_CHUNK and smoothing** — COLOR_CHUNK reduced 8→2, smoothing always enabled (committed c7381a9). This improves rendering of any data.

**Cause B (data + renderer): ANLZ low-resolution + hard-edge rendering** — the waterfall returns rekordbox ANLZ (~400 points) instantly. Background FFT (10K points) should upgrade it but IS NOT LANDING — confirmed in runtime testing. The waveform stays at ANLZ quality permanently.

**Two sub-problems:**
1. **FFT upgrade pipeline broken** — `waveform_ready` event either not firing, not being received, or data not being applied. Must debug the background FFT → event → frontend listener → re-render chain.
2. **Even with correct data, the renderer produces hard-edge color bands** — `fillRect` creates pixel-perfect rectangles that don't interpolate between adjacent colors. Need gradient-based or interpolated color rendering for smooth Lexicon-quality output. This is a rendering architecture change, not a parameter tweak.

**Status (updated 2026-04-01 session 2):**
- Gradient-based renderer with source-atop compositing now in place — smooth color transitions ✓
- ANLZ path mismatch FOUND AND FIXED: `load_anlz_waveform` was using `.to_lowercase()` instead of `normalize_path()` — ANLZ never matched library track paths (missing `file://localhost` strip + URL decode). Now uses `normalize_path()` for consistent comparison.
- ANLZ resolution bumped from 1200 → up to 4000 points (full PWV5 resolution)
- Active-track priority bypass: FFT for the currently selected track always runs regardless of concurrency cap
- Race-free CAS replaces non-atomic load-then-add in concurrency gate
- **Needs runtime verification** — all fixes committed but not yet tested in running app
**1c. File path resolution** — ~~enrichment apply fails with "No such file or directory"~~ FIXED: added `decode_file_url()` to strip `file://localhost` and URL-decode before filesystem operations. Applied in `batch_write_tags_inner` and `apply_enrichment_inner`. Needs runtime verification.
**1d. Enrichment matching quality** — ✓ DIAGNOSTICS LANE CLOSED. Lucene escaping fixed, website API trust filter (60%) working, Beatport comma retry (Option B) working, provider-path instrumentation resolved the comma-variant mystery. Root cause of remaining no-match cases: malformed metadata (empty artist, artist+collab collapsed into title). This is not a retry/threshold/query bug — it's an enrichment intelligence gap. Phase 2 scoring tuning still deferred.
**1h. Malformed metadata recovery** — ✓ FIRST PASS COMPLETE. Derived search-input splitting for collapsed artist/title when artist is empty. Splits on spaced dash separators (en-dash, hyphen, em-dash). Known failing case `&ME, Black Coffee – The Rapture Pt.III` now matches at 97%. Search-input recovery only — no stored tags rewritten. Unit tests cover positive + negative cases. Broader recovery (feat/ft patterns, comma-based artist lists, more separator variants) remains for future passes.

**Product direction (not immediate scope):** Missing Tags should eventually support richer corrections including title cleanup and album art, not just basic metadata fields. That broader enrichment surface expansion is separate from the immediate malformed-metadata recovery task.
**1e. Light theme unreachable** — Settings shows "Dark" only, no toggle
**1f. Source preference not persisting** — "All" reverts to "rekordbox" on relaunch
**1g. Waveform zoom disappears** — ~~static blit effect missing `zoom` dep~~ FIXED: added `zoom` to deps of static blit effect in WaveformRenderer.tsx

### 2. Systemic Design Problems
The design system itself is wrong for real-world use on real monitors.

**2a. Typography too small** — base sizes 10-13px are below comfortable desktop reading. Global token pass completed (efb3af2) but most panels hardcode font sizes instead of using tokens, so typography bump had LIMITED propagation. Targeted hardcoded value pass completed for highest-impact surfaces (23c6a6c). Latest runtime screenshot confirms text is still too small in many areas — further per-panel work needed.
**2b. Contrast too weak** — text opacities 0.28-0.60 are too dim, especially on non-ideal displays
**2c. Space misused** — max-width constraints (640-780px) waste screen, cards too small, panels sparse. Changelog/feedback banners at top of every screen consume vertical space that should be content.
**2d. No visual hierarchy** — no consistent system for guiding the eye to primary/secondary/tertiary content
**2e. Display robustness** — 60+ backdrop-blur declarations, 0.5px subpixel borders, 2% opacity layers produce artifacts on non-retina displays. Glass effects too fragile across monitor types.

#### Display Quality Policy (embedded from assessment)
- **Blur:** `--blur: 12px` (was 20px), `--blur-dialog: 20px` (was 40px). Remove backdrop-filter from cards, list items, health overview cards. Keep only on true overlays (modals, Commander, Activity dropdown, dialog backdrops).
- **Opacity:** `--bg-glass: rgba(255,255,255,0.05)` (was 0.02), `--bg-surface: rgba(10,10,20,0.98)` (was 0.95). Minimum 5% opacity for any intentional visual element.
- **Borders:** Replace all `0.5px` subpixel box-shadows with `1px` at half opacity. Same visual weight on retina, crisp on non-retina.
- **Ambient effects:** Background orb blur 60px (was 100px). Reduces GPU strain and gradient banding.
- **Error toasts:** Must be large enough to show full error messages for critical operations (tag writes, sync, restore).

### 3. Product Flow / UX Problems
Panels that are mechanically functional but conceptually wrong or confusing.

**3a. Set Builder** — emoji categories, no AI vision input, no seed tracks, preset energy arcs don't match DJ thinking
**3b. Practice Mode** — two empty search boxes, no track browser, no dual-deck, no transition testing
**3c. Community** — profile setup looks like a plain HTML form, no premium branding, no social proof
**3d. Stores** — empty search box with no default content, no browsable charts/releases
**3e. Backups** — safety not prominent enough, no "Create Backup Now" button, backup contents unclear
**3f. Export** — clunky grid, no safety assurance about not damaging existing USB content
**3g. Sync** — functional but needs clearer "what will change" preview and stronger safety messaging
**3h. Start view** — always Library Health; should consider starting on Library or remembering last view
**3i. Notification click-through UX** — routing IS correctly wired (`handleReview` → `onNavigate(reviewTarget)` → `setView`), but the UX is unclear. Badge click only opens dropdown; user must find "Review →" button inside. After clicking Review, task moves to completed — no way to re-navigate. Consider: badge click with single review → direct navigate; or make Review button more prominent. Not broken code, but a clarity/discoverability issue.
**3j. Missing Tags UI hierarchy** — layout needs stronger structure, clearer visual hierarchy, better readability. The toolbar, filter pills, track table, and enrichment review cards all need a design pass. This is a product-flow + visual design issue, not just code.

### 2f. Enrichment artwork + metadata richness
`artwork_url`, `store_url`, `preview_url` fields exist in the `TrackResult` interface (enrichment.ts) but are hardcoded to `""` in `batchResultToAnalysis()`. Provider responses should pass artwork/store URLs when available. Display as thumbnail in enrichment review cards. Keep it simple — artwork as visual context, not clutter.

**3k. Playlist navigation / sidebar IA** — ✓ RUNTIME VERIFIED & CLOSED. Source tabs [All | rekordbox | Serato] in All Libraries mode. Default "All" shows both with inline source headers. "My Playlists" replaces "Cadence". "New" dropdown fixed (overflow clipping root cause). Auto-scroll to new playlist. Single-source mode clean. UNKNOWN folder is pre-existing/separate.

### 4. Naming / Labels
**4a. "Unplayed in Software" → "Stale Tracks"** — user prefers the intuitive DJ term. Rename in nav/cards/references. Add honest in-panel disclaimer: "Tracks with zero plays in rekordbox or Serato software. CDJ/XDJ hardware plays are not tracked." This preserves accuracy while using the name DJs understand.
**4b. Splash** — missing animated wave bar Cadence logo
**4c. Activity panel text** — redundant labels, overwhelming raw issue count

### 5. Architecture / Maintainability
Not blocking beta but affect long-term velocity.

**5a. LibraryPanel** — 3051 lines, LibraryColumns extraction started but not consumed
**5b. HealthPanel** — 2464 lines, HealthDrilldown still >1000 lines inline
**5c. lib.rs** — 5549 lines, 119 commands, analysis pipeline could be extracted

---

## Master Fix Plan

### Must Fix Now (blocks beta credibility)

| # | Root Problem | What | Status |
|---|-------------|------|--------|
| 1 | 2a-2e | **Systemic design token overhaul** | ✓ Global pass done (efb3af2, 23c6a6c). Per-panel work remains. |
| 2 | 1b | **Waveform** | ⏸ PAUSED — 5 fixes committed (ANLZ path, priority bypass, resolution, zoom, diagnostics). Improved but not fully premium. Needs runtime verification. Intentionally parked — not forgotten. |
| 3 | 1c | **Enrichment file path resolution** | ✓ Fixed (`decode_file_url`). Needs runtime verification. |
| 4 | 1e | **Light theme toggle** | ✓ Fixed — re-enabled Light + Auto options in SettingsPanel. 688 light-theme CSS rules already exist across 29 files. |
| 5 | 1f | **Source preference persistence** | ✓ Fixed — prefs were loaded in useEffect (async) but consumed in useState initializer (sync). Moved to synchronous initialization in App.tsx. |
| 6 | 1d | **Enrichment matching quality** | `&` breaks MusicBrainz, scoring too permissive |
| 7 | 4a | **Rename "Unplayed in Software" → "Stale Tracks"** | User explicitly dislikes current name |
| 8 | 1a | **Runtime re-test audio playback** | Fix committed, needs verification |

### Should Fix Now (materially improves beta quality)

| # | Root Problem | What | Why |
|---|-------------|------|-----|
| 8 | 3e | **Backups safety UX** | "This is peoples data" — Restore is too easy to trigger, no Create Backup button, backup contents unclear. Safety-critical surface. |
| 9 | 4b | **Splash animated logo** | First impression surface |
| 10 | 4c | **Activity panel text cleanup** | Already partially fixed, needs finishing |
| 11 | 3h | **Start view: remember last view or default to Library** | Library Health is maintenance, not home. Fix, not decision. |
| 12 | 2d | **Per-panel hardcoded value fixes** after global token pass | Health cards, Activity, batch toolbar, enrichment review |
| 13 | 3a+3b | **Set Builder + Practice: add "Early Preview" treatment** | Don't defer entirely — these panels damage impressions. Add clear "this is an early preview" state with honest scope labeling. Not a full redesign, just an honest frame. |

### Major Opportunities (improve significantly but are larger scope)

| # | Root Problem | What | When |
|---|-------------|------|------|
| 14 | 3c | Community profile redesign | After systemic design pass |
| 15 | 3d | Stores browsable content | After systemic design pass |
| 16 | 3f | Export safety assurance | After systemic design pass |
| 17 | 3g | Sync clearer preview + safety messaging | After systemic design pass |
| 18 | 3a | Set Builder full AI redesign | v0.9.5 — needs product rethink |
| 19 | 3b | Practice full dual-deck | v0.9.5 — needs product rethink |

### Manual/Runtime Re-Test Required
- Audio playback after fallback fix
- Waveform after visibility fix
- Enrichment after path/scoring fix
- Light theme after toggle fix
- Source persistence after fix
- ALL panels after systemic design token overhaul (hot reload check)

### Release Gating
- `NEXT_PUBLIC_APP_URL=https://cadencedj.com` confirmed on Vercel
- All functional blockers resolved
- Systemic design pass applied and visually verified
- **Backup restore confirmation dialog runtime-verified** (trust-critical — never tested at runtime)
- Activity Center visible and functional during at least health scan + one other workflow
- At least one full walkthrough after all fixes

---

## What The Global Token Pass Does NOT Solve
These require panel-specific or product-level work after the token overhaul:
- Health overview cards: hardcoded `font-size: 9-12px` values, not tokens
- Activity dropdown: hardcoded sizes and redundant label structure
- Missing Tags batch toolbar: layout/spacing problem, not just font size
- Enrichment review cards: layout density problem
- Waveform canvas rendering: canvas API, not CSS
- Panel concept problems (Set Builder, Practice, Community, Stores): product design, not tokens
- Backup safety UX: interaction design, not typography
- Error toast sizing: component-level change
- Changelog/feedback banner vertical space: structural layout decision

## Protect What Works
Do NOT break these during fixes — they are the premium foundation:
- Health scan animation (rotating ring, phase progression)
- Library table virtual scrolling at 21K+ tracks
- Activity Center concept (grouped states, amber/rose badge)
- Camelot key coloring on tracks
- Health overview repair-queue ordering (3x2 numbered grid)
- Commander palette navigation
- Sidebar nav reorganization

## Proposed Execution Order

```
1. Systemic design token overhaul
   - Typography, contrast, blur, borders, opacity, space, ambient effects
   - Changelog/feedback banner space reduction
   → runtime hot-reload check on all panels

2. Runtime re-test audio playback (fix already committed)

3. Waveform visibility fix (canvas rendering/normalization)
   → runtime re-test

4. File path resolution + enrichment quality
   - Fix path encoding/normalization for tag writes
   - Fix `&` character handling in MusicBrainz queries
   - Raise high-confidence threshold from current level
   → runtime re-test with known tracks (&ME, Bel Mercy)

5. Light theme toggle + source preference persistence
   → runtime re-test

6. Backups safety UX (Restore prominence, Create Backup, content clarity)

7. Naming + labels (Stale Tracks rename, splash logo, Activity text, Start view)

8. Set Builder + Practice "Early Preview" treatment

9. Per-panel hardcoded value fixes (evaluate what remains after token overhaul)

10. Panel concept improvements (Community, Stores, Export, Sync)
    → each evaluated after the systemic pass

11. Full manual validation walkthrough

12. Beta ship preparation
```

---

## What Gets Removed From The Old Task List
The entire flat list of 37 individual tasks (#14-#50) has been deleted. They are superseded by:
- This master plan (grouped root problems)
- `plans/V094-RUNTIME-VALIDATION-NOTES.md` (preserved findings)
- The root problem model in active working memory

No individual task from the old list is lost — every finding is captured in the runtime notes and regrouped here into root causes.
