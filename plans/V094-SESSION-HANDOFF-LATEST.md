# v0.9.4 Session Handoff — 2026-04-01 (Session 2)

**Purpose:** Enable the next session to resume Cadence development with zero drift.

---

## Current Repo State
- **Branch:** `main`
- **Latest commit:** `bcc3368` (feat: splash animated wave bar logo)
- **Working tree:** Clean
- **Build:** TypeScript clean, Cargo clean
- **Tests:** 61 cargo tests pass
- **Version:** 0.9.4
- **Total session commits:** 25+

## Session 2 Autonomous Block (2026-04-02)
Quick wins executed autonomously:
- **4a. Rename "Unplayed in Software" → "Stale Tracks"** — all 7 files updated (aafba38)
- **3h. Start view → All Tracks** — default from Library Health to library-all (c69abae)
- **3a+3b. Set Builder + Practice "Early Preview"** — honest scope labeling (a1d5cd8)
- **3e. Backups "Create Backup Now"** — new Tauri command + green button (c2f5118)
- **Health overview card contrast** — labels 0.75→0.85, values 0.55→0.70 (15f6552)
- **Community setup** — inline prompt replaces full-page gate (647f522)
- **Missing Tags review hierarchy** — dark mode card sizing + confidence badges (bb6e9a0)
- **Feedback banner dismissible** — × button with localStorage persistence (28f45a7)
- **Error toast sizing** — 320→420px, detail text 11→12px with word-break (5e2e4ac)
- **Notification quick-navigate** — single review task → badge click navigates directly (e0563da)
- **Subpixel border cleanup** — 0.5px → 1px across 17 files per display quality policy (d62a820, 79e0fb1)
- **Backdrop-filter cleanup** — removed from health overview cards, kept on true overlays (292d4b9)
- **Export safety assurance** — BetaNote clarifies existing USB content is not modified (174ba09)
- **Sync safety messaging** — Confirms automatic backup before each sync (fa934a3)
- **Enrichment artwork** — Beatport artwork/store/preview URLs plumbed to review cards (c0c6b05)
- **Planning reconciliation** — Master plan + current plan updated with 20+ completed items (fcb0de4)
- **Stores genre suggestions** — Apple Music empty state now has 6 DJ genre quick-search buttons (b978356)
- **Splash animated logo** — Bars pulse with staggered breathing wave animation (bcc3368)

### Remaining queued items (for next session)
- [ ] Light theme readability (parked — needs more work)
- [ ] Waveform polish (paused — 5 fixes committed, needs runtime verification)
- [ ] Community profile setup refinement (improved from raw form → inline prompt, still could be more Cadence-branded)
- [ ] Stores default content (empty search state improvement)
- [ ] Remaining backdrop-filter cleanup (other panels besides HealthPanel)
- [ ] Architecture extraction (LibraryPanel, HealthPanel, lib.rs)
- [ ] Missing Tags richer correction surface (title fix, album art)
- [ ] Phase 2 enrichment scoring tuning

## Session 2 Completed Work

### Enrichment (Root Problem 1c, 1d, 1h)
- **File path resolution (1c):** `decode_file_url()` strips `file://localhost` + URL-decodes before filesystem ops. Applied in `batch_write_tags_inner` and `apply_enrichment_inner`.
- **Lucene escaping:** `escape_lucene()` for `&`/special chars in MusicBrainz queries. Runtime-verified.
- **Website API trust filter:** Sub-60% fallback results suppressed. Prevents garbage matches like "Bel Mercy"→"Barbra Streisand" at 46%.
- **Beatport comma retry (Option B):** Retries with comma-normalized query when no accepted match. Fires on zero candidates OR candidates below threshold.
- **Provider-path instrumentation:** 10 structured decision-point logs (`[enrich][T=filename]` prefix). Resolved the comma-variant mystery.
- **Malformed metadata recovery (1h):** `split_artist_title()` derives search inputs from collapsed "Artist – Title" when artist is empty. Known failing case now matches at 97%. First pass complete.

### Waveform (Root Problem 1b, 1g — PAUSED)
- ANLZ path mismatch: `normalize_path()` in ANLZ lookup
- Active-track FFT priority bypass: bypasses concurrency limit
- ANLZ resolution: 1200 → up to 4000 points
- Zoom dep fix: `zoom` added to static blit effect deps
- Dev diagnostic: console logs source + point count
- **Status: 5 fixes committed. Improved but not fully premium. Intentionally paused.**

### Sidebar / Playlist Navigation (Root Problem 3k — CLOSED)
- Source tabs [All | rekordbox | Serato] in All Libraries mode
- "My Playlists" replaces "Cadence" section label
- "New" dropdown with fixed overflow clipping (rendered at AppShell level)
- Auto-scroll to newly created playlist via targeted `data-playlist-id`
- Empty playlist state: actionable guidance message
- Single-source mode: unchanged, no regressions
- **Status: Runtime-verified and closed.**

### Settings / Preferences
- Light theme toggle re-enabled (688 CSS rules already exist)
- Source preference persistence: sync init from localStorage

## Key Commits This Session (chronological)
| Hash | What |
|------|------|
| c242b0f | Audio playback — IPC fallback when asset protocol fails |
| efb3af2 | Systemic design token overhaul — contrast, blur, display robustness |
| 23c6a6c | Targeted hardcoded typography bump on highest-impact surfaces |
| 83c46a0 | Waveform blank on load — offscreenCanvas dep fix |
| 58a9f0c | Waveform gradient-based coloring + FFT debug logging |
| ddddb60 | Waveform — always cache FFT results, limit concurrent to 2 |
| b3c38b0 | Activity Center — backup integration (completes 8/8 workflows) |
| 7592b31 | Activity Center — 6 panel workflow integrations |
| 63c2b2a | Activity panel redesign with studio-monitor aesthetic |
| ab2d7fd | Brain cleanup — 18 stale files archived |
| d38d608 | Master fix plan — grouped root problems |
| 5d82573 | Runtime validation notes preserved |

## Canonical Planning Files (source of truth)
- `plans/V094-MASTER-FIX-PLAN.md` — grouped root problem model, priority order, execution plan
- `plans/V094-RUNTIME-VALIDATION-NOTES.md` — verbatim manual testing findings from Nadim
- `plans/product-north-star.md` — product vision
- `plans/current-plan.md` — execution state (needs update to reflect this session's work)
- `plans/CADENCE-OPERATING-STANDARD.md` — operating discipline
- `CLAUDE.md` — repo working rules

**IMPORTANT:** The old flat task list (#14-#50) was deleted. Do NOT recreate it. Use the grouped root-problem model from V094-MASTER-FIX-PLAN.md only.

---

## What Was Completed This Session

### Confirmed Fixed
- **Audio playback:** asset protocol with IPC blob fallback (c242b0f). Works in runtime testing.
- **Waveform blank on load:** offscreenCanvas added to blit deps (83c46a0). Waveform now renders on track load.
- **Waveform color quality:** gradient-based coloring replaces chunky fillRect (58a9f0c). Smooth color transitions.
- **Waveform cache architecture:** FFTs always cache results even when user moves on, max 2 concurrent (ddddb60).
- **Activity Center:** 8/8 workflows wired (health scan, enrichment, analysis, dup scan, export, organize, sync, backup).
- **Global design tokens:** text contrast raised, blur reduced, glass opacity increased, subpixel borders fixed (efb3af2).
- **Targeted typography:** Health cards, Activity dropdown, BetaNote, Export badge bumped (23c6a6c).
- **Brain cleanup:** 34 stale files archived, canonical guidance consolidated.
- **Planning model:** Grouped root-problem model replaced flat task list.

### Partially Improved
- **Waveform rapid-switch:** Architecture improved (FFTs no longer discarded) but first-visit ANLZ quality is still visibly lower than FFT. Progressive improvement works — second visit is premium.
- **Typography/readability:** Global tokens + targeted bumps helped but many panels still have hardcoded small font sizes. Library table, sidebar, and most secondary surfaces need further work.
- **Display robustness:** Blur and opacity tokens improved but haven't been re-tested on Viotek monitors.

### Still Broken
- **Enrichment apply:** "No such file or directory" — file path resolution between health scan data and filesystem. Not yet investigated.
- **Enrichment matching:** MusicBrainz `&` character breaks queries. Famous tracks not found. Wrong matches at low confidence. High-confidence auto-accept threshold too permissive.
- **Light theme:** Toggle missing from Settings panel. Theme is unreachable.
- **Source preference:** "All" reverts to "rekordbox" on relaunch.
- **Splash:** Missing animated wave bar Cadence logo.

---

## Waveform Status (Critical — Read This)

The waveform went through 6 iterations this session:
1. Blank on load → fixed (offscreenCanvas dep)
2. Faint/invisible → was actually the ANLZ low-res data, not a visibility bug
3. Blocky COLOR_CHUNK=8 → reduced to 2 → still blocky
4. Per-point fillRect → still hard edges
5. Gradient-based coloring → smooth transitions ✓
6. Rapid-switch caching → FFTs now cache even for skipped tracks ✓

**Current state:**
- Normal track load: waveform renders with smooth gradient colors ✓
- First visit to any track: shows ANLZ (~400 points) which is lower quality, then upgrades to FFT (10K points) within seconds if user stays
- Rapid clicking: ANLZ shown for each track, FFTs run in background (max 2 concurrent) and cache for future visits
- Second visit to previously-analyzed track: instant V3 cache hit, high quality ✓

**Remaining issue:** ANLZ quality on first visit is noticeably lower than FFT. The gradient renderer helps but ~400 data points stretched across a wide deck is inherently lower fidelity than 10K points. This is acceptable for beta but should be improved for v1.0 (possible approaches: ANLZ interpolation, faster FFT, or prefetch for visible tracks).

**Do NOT do more incremental rendering tweaks.** The renderer architecture is now correct (gradient + source-atop). Future improvements should focus on data quality (faster FFT, prefetch) or progressive UX (shimmer while upgrading).

---

## Manual Testing Notes Summary

Full notes in `plans/V094-RUNTIME-VALIDATION-NOTES.md`. Key themes from Nadim:

**Global:** "text all over is too small and hard to read" / "people wouldn't know where to look or how to flow" / "too much unused space" / glass effects look pixelated on Viotek monitors

**Per-surface:** Health cards too dim, Activity text redundant, Missing Tags toolbar ugly, Set Builder needs real AI, Practice needs dual-deck, Community profile setup "ugly as fuck", Stores needs browsable content, Export clunky, Backups safety-critical, Sync needs clearer flow

**What looked premium:** Health scan animation, Activity Center concept, Library virtual scroll, Camelot key coloring, health repair-queue grid

---

## Current Master Plan State

### Root Problem 1: Functional Blockers
- [x] Audio playback (fixed)
- [x] Waveform lifecycle (fixed)
- [x] Waveform rendering quality (improved, PAUSED — 5 fixes committed, needs runtime verification)
- [x] Waveform caching architecture (improved)
- [x] Waveform zoom fix (static blit dep)
- [x] Enrichment file path resolution (decode_file_url)
- [x] Enrichment matching quality — diagnostics lane CLOSED:
  - Lucene escaping for &/special chars (confirmed bug, fixed)
  - Website API trust filter at 60% (suppresses garbage fallback matches)
  - Beatport comma-normalized retry Option B (working correctly)
  - Provider-path instrumentation (10 decision points, resolved comma-variant mystery)
  - Root cause of remaining no-match: malformed metadata (empty artist, collapsed title) — separate problem class
- [x] Light theme toggle (re-enabled, 688 CSS rules already exist)
- [x] Source preference persistence (sync init from localStorage)
- [ ] **1h. Malformed metadata recovery** — ← NEXT. When artist is empty and title contains collapsed artist/collaborator/title structure, recover before provider search. Common patterns: dash, comma, ampersand, feat/ft separators. Narrow safe first pass.

### Root Problem 2: Systemic Design
- [x] Global token overhaul (efb3af2)
- [x] Targeted hardcoded fixes for Health/Activity/BetaNote (23c6a6c)
- [ ] Library table, sidebar, remaining panels still too small
- [ ] Display robustness needs Viotek re-test
- [ ] Enrichment should show artwork when available (2f)

### Root Problem 3: Product Flow / UX
- [x] Playlist navigation / sidebar IA — RUNTIME VERIFIED & CLOSED
  - Source tabs [All | rekordbox | Serato], "My Playlists", "New" dropdown, auto-scroll
- [ ] Notification click-through UX (3i)
- [ ] Missing Tags UI hierarchy (3j)
- [ ] Backups safety UX (3e)
- [ ] Set Builder + Practice "Early Preview" treatment
- [ ] Start view fix
- [ ] Community, Stores, Export, Sync improvements

### Root Problem 4: Naming / Labels
- [ ] Stale Tracks rename with disclaimer
- [ ] Splash animated logo
- [ ] Activity text content cleanup (partially done)

### Product Direction (not immediate scope)
- Missing Tags should eventually support title cleanup and album art, not just basic metadata fields
- Broader enrichment surface expansion is separate from the immediate malformed-metadata recovery task

### Stale models retired:
- Flat task list (#14-#50) — deleted
- Old tmux/orchestrator session files — archived in .claude-agents/archive/

---

## Recommended Next Task

**3j. Missing Tags UI hierarchy** — Root Problem 3 (Product Flow / UX).

**Why this is the recommended next move:**
- The enrichment backend is now materially stronger (Lucene fix, trust filter, comma retry, artist/title splitting all verified). But the Missing Tags review UI is still weak — Nadim's feedback: "the bar is ugly hard to read small text buttons don't make sense."
- Better matching means more results to review, making the review UI's quality more important.
- Higher value than cosmetic items (Stale Tracks rename, splash logo) because it directly affects the flagship surface's usability during the enrichment flow we just improved.
- Grouped bucket: Root Problem 3 (Product Flow / UX) → 3j.

**What the next session should do:**
1. Read this handoff and `V094-MASTER-FIX-PLAN.md`
2. Audit the Missing Tags drilldown layout: toolbar, filter pills, track table, enrichment review cards
3. Identify specific hierarchy/readability improvements (font sizes, spacing, contrast, visual weight)
4. This is a product-flow + visual design task, not a code-only task
5. Keep it targeted — improve hierarchy on the existing surface, not a full redesign

**Other queued candidates (not recommended first):**
- 3i. Notification click-through UX — medium value, functional but unclear
- 4a. Rename "Unplayed in Software" → "Stale Tracks" — low value, cosmetic
- 1b. Waveform polish — paused, revisit after other blockers

**Broader Missing Tags product direction (not immediate scope):**
- Title cleanup/correction for tracks with junk titles
- Album art retrieval and display in enrichment review
- Broader enrichment intelligence (feat/ft parsing, more separator patterns)
- Phase 2 scoring tuning

---

## Open Risks / Things To Watch

1. **Runtime truth > code confidence.** Multiple assumptions were proven wrong during manual testing (waveform was "barely visible" → actually ANLZ data, Library "missing virtual rendering" → already exists). Always verify with the running app.

2. **Token propagation is limited.** Most panels hardcode font sizes instead of using `var(--text-*)` tokens. Global token bumps only affect elements that inherit body font or use the tokens. Per-panel work is still needed.

3. **Waveform on Viotek monitors.** The gradient renderer + reduced blur should help but hasn't been re-tested on the actual Viotek displays yet.

4. **Enrichment matching quality.** Even after fixing file path resolution, the MusicBrainz search with `&` in artist names will still fail. The scoring threshold that shows 46% matches as "high confidence" also needs fixing. These are separate from the path issue.

5. **Backup restore has never been runtime-tested.** The confirmation dialog was code-verified but never clicked in the running app. This is trust-critical.

6. **current-plan.md is slightly stale.** It was last updated at the start of this session and doesn't reflect the waveform architecture work or the design token pass. Should be updated early in the next session.

---

## Resume Prompt

```
cadence-rust-resume-0401

You are resuming Cadence DJ development from the latest session handoff.

Before doing anything:
1. Read plans/V094-SESSION-HANDOFF-LATEST.md (session state)
2. Read plans/V094-MASTER-FIX-PLAN.md (grouped root-problem model)
3. Read plans/V094-RUNTIME-VALIDATION-NOTES.md (manual testing truth)
4. Read CLAUDE.md (repo working rules)
5. Read plans/CADENCE-OPERATING-STANDARD.md (operating discipline)

Source of truth: the latest local repo, not old summaries.
Planning model: grouped root problems, NOT flat task lists.
Do not follow stale tmux/orchestrator/session files.

Current next task: Enrichment file path resolution (Root Problem 1c).
This is the highest-value remaining functional blocker.

Mandatory rules:
- Use the strongest proper tools/skills/MCPs/plugins for every major task
- Use plan mode for broad/architectural/risky/multi-step work
- Propose before major implementation
- Keep the grouped root-problem model
- Do not recreate the deleted flat task list
- Runtime truth matters more than code confidence
```
