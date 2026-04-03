# v0.9.4 Session Handoff — 2026-04-02

**Purpose:** Enable the next session to resume Cadence development with zero drift.

---

## Current Repo State
- **Branch:** `main`
- **Latest commit:** `f781a6a` (docs: handoff update)
- **Working tree:** Clean
- **Build:** TypeScript clean, Cargo clean
- **Tests:** 61 cargo tests pass (includes decode_file_url, split_artist_title positive/negative)
- **Version:** 0.9.4
- **Total session commits:** ~26 meaningful commits across sessions 2+3

---

## What Was Completed This Session

### Enrichment Quality (Root Problem 1c, 1d, 1h)
- **File path resolution:** `decode_file_url()` strips `file://localhost` + URL-decodes. Applied in `batch_write_tags_inner` and `apply_enrichment_inner`. Unit-tested. High confidence but one runtime tag-write error was observed on a specific Downloads-path track — root cause not fully proven.
- **Lucene escaping:** `escape_lucene()` for MusicBrainz queries. Runtime-verified — `&ME` tracks now match.
- **Website API trust filter:** Sub-60% fallback results suppressed. Prevents garbage matches.
- **Beatport comma retry (Option B):** Retries with comma-normalized query on no accepted match. Working correctly.
- **Provider-path instrumentation:** 10 structured decision-point logs (`[enrich][T=filename]` prefix). Resolved the comma-variant mystery definitively.
- **Malformed metadata recovery:** `split_artist_title()` derives search inputs from collapsed "Artist – Title" when artist is empty. Runtime-verified at 97% on known failing case.
- **Enrichment artwork:** Beatport artwork/store/preview URLs now plumbed through `ProviderMatch.fields` → `batchResultToAnalysis` → review card thumbnail display.

### Waveform (Root Problem 1b, 1g — PAUSED)
- ANLZ path mismatch fixed (`normalize_path()` in ANLZ lookup)
- Active-track FFT priority bypass (bypasses concurrency limit for selected track)
- ANLZ resolution bumped from 1200 → up to 4000 points
- Zoom dep fix (`zoom` added to static blit effect deps)
- Dev diagnostic (console logs waveform source + point count)
- **Status: 5 fixes committed. Improved but not fully premium. INTENTIONALLY PAUSED — not forgotten.**

### Sidebar / Playlist Navigation (Root Problem 3k — CLOSED)
- Source tabs [All | rekordbox | Serato] in All Libraries mode
- "My Playlists" replaces confusing "Cadence" label
- "New" dropdown with overflow clipping fix (rendered at AppShell level)
- Auto-scroll to newly created playlist via `data-playlist-id`
- Empty playlist state: actionable guidance message
- Single-source mode: unchanged, no regressions
- **Status: Runtime-verified and closed.**

### Settings / Preferences
- Light theme toggle re-enabled (688 CSS rules already exist)
- Source preference persistence: sync init from localStorage
- Light theme readability: local overrides added for Missing Tags review surface, but still needs deeper work. **PAUSED.**

### UI / UX / Product Flow (Autonomous Block)
- **Stale Tracks rename:** "Unplayed in Software" → "Stale Tracks" across 7 files
- **Start view:** Default → All Tracks (was Library Health)
- **Set Builder + Practice:** "Early Preview" honest scope framing
- **Backups:** "Create Backup Now" button + new `create_manual_backup` Tauri command
- **Health overview cards:** Contrast bump (labels 0.75→0.85, values 0.55→0.70)
- **Feedback banner:** Dismissible with × button + localStorage persistence
- **Error toasts:** Container 320→420px, detail text 11→12px with word-break
- **Notification:** Quick-navigate — single review task clicks badge → navigates directly
- **Subpixel borders:** 0.5px → 1px across 17+ files per display quality policy
- **Backdrop-filter:** Removed from health overview cards (kept on true overlays)
- **Export safety:** BetaNote clarifies existing USB content is not modified
- **Sync safety:** Confirms automatic backup before each sync
- **Community:** Full-page setup gate replaced with inline prompt + expandable form
- **Missing Tags review hierarchy:** Dark mode card sizing improved (15px name, 13px artist, 13px score badge, 13px field rows)
- **Stores:** Genre suggestion buttons on Apple Music empty state (Tech House, Melodic Techno, etc.)
- **Splash:** Animated wave bar logo with staggered breathing pulse

---

## Current Truth

### Confirmed Fixed
- Enrichment file path resolution (decode_file_url) — code + unit tests
- MusicBrainz Lucene escaping — runtime-verified
- Website API trust filter at 60% — runtime-verified
- Beatport comma retry (Option B) — runtime-verified
- Artist/title splitting for collapsed metadata — runtime-verified at 97%
- Source preference persistence — code fix
- Light theme toggle — re-enabled
- Playlist sidebar IA — runtime-verified
- Start view → All Tracks — code fix
- Stale Tracks rename — code fix across 7 files
- Notification quick-navigate — code fix
- Backups Create Backup Now — code + Tauri command
- Set Builder + Practice Early Preview — code fix
- Feedback banner dismissible — code fix
- Error toast sizing — code fix
- Subpixel borders 0.5px → 1px — code fix across 17 files
- Backdrop-filter on health cards — removed
- Export/Sync safety messaging — code fix
- Community inline prompt — code fix
- Enrichment artwork from Beatport — plumbed through
- Stores genre suggestions — code fix
- Splash animated wave bars — code fix

### Improved But Needs Runtime Confidence
- Waveform: 5 fixes committed but only partially runtime-tested. ANLZ path fix, priority bypass, resolution bump — all need runtime verification under real browsing conditions.
- Enrichment file path: `decode_file_url` is unit-tested but one runtime tag-write error was observed. Root cause not fully proven — could be the track file genuinely missing from disk.
- Audio playback: IPC blob fallback fix committed (c242b0f). Needs runtime re-test.

### Intentionally Paused
- **Waveform premium quality:** Improved but not Lexicon-quality. Parked to focus on other beta blockers. Resume after core workflow surfaces are solid.
- **Light theme readability:** Local overrides added, structural transitions at 0.7s, but overall light mode still too washed/weak. Needs deeper surface-by-surface work. Parked.
- **Phase 2 enrichment scoring tuning:** Remove +0.1 baseline, adjust thresholds, retune UI confidence tiers. Deferred until runtime evidence shows it's needed after Phase 1 fixes.

### Lower-Priority Remaining
- Community profile setup refinement (improved from raw form → inline prompt, still generic)
- Library table typography (9-10px hardcoded values → larger)
- Architecture extraction (LibraryPanel 3051 lines, HealthPanel 2464 lines, lib.rs 5549 lines)
- Missing Tags richer correction (title fix, album art) — product direction
- Stores full browsable content (beyond genre suggestions)
- Splash logo — animating but may need refinement

---

## Runtime Truth (Key Observations)

### What Passed in Runtime
- Health scan animation, Activity Center, Library virtual scroll, Camelot key coloring — all premium
- Enrichment: &ME tracks now match, artist/title splitting works at 97%, garbage matches suppressed
- Sidebar: source tabs work, persistence works, single-source mode clean
- Source preference persists correctly
- Missing Tags review cards in dark mode: hierarchy reads well

### What Still Felt Broken
- Light theme is still too washed out / low contrast for comfortable use
- Community setup surface still feels generic despite improvements
- Waveform quality on first visit is still visibly lower than FFT (ANLZ resolution gap)
- Some Missing Tags tracks show tag-write errors (path resolution edge cases)

### Strong User Observations (Do Not Forget)
- "text all over is too small and hard to read" — partially addressed but per-panel work remains
- "people wouldn't know where to look or how to flow" — hierarchy improvements helped but not fully solved
- "CleanMyMac is the UX reference" — fluid, organized flow
- Community profile setup was "ugly as fuck" — improved from raw form but still needs Cadence branding
- Backups are "peoples data" — Create Backup Now button added
- Stale Tracks naming was user-requested — done
- Apple-style contextual tips system desired for future (saved in memory)
- Missing Tags should eventually support title correction and album art

---

## Waveform Status

### Fixed
- Blank on load → offscreenCanvas dep fix
- ANLZ path mismatch → normalize_path() in lookup
- Active-track FFT priority → bypasses concurrency limit
- ANLZ resolution → 1200 → up to 4000 points
- Zoom disappears → zoom dep added to static blit effect
- Gradient-based renderer → smooth color transitions
- FFT caching → always caches even if user moves on

### Still Unresolved
- First-visit ANLZ quality is still visibly lower than FFT (data resolution gap, not renderer)
- Premium rapid-browsing feel not yet achieved
- Not yet re-tested on Viotek non-retina displays

### Why Paused
Other beta-critical surfaces (enrichment, sidebar, safety) were higher priority. Waveform is improved enough for beta. Premium quality is a v1.0 goal.

### Next Waveform Task (When Resumed)
Runtime verification of all 5 fixes under real browsing conditions. Then: ANLZ interpolation or FFT prefetch for visible tracks to close the first-visit quality gap.

---

## Active Remaining Work

### Next Priority
- **Missing Tags richer correction surface** — title cleanup when artist is recovered, album art display. This builds on the enrichment intelligence work (artist/title splitting) and the artwork plumbing (Beatport URLs now flow through).

### Active
- Community profile setup Cadence-branded refinement
- Library table typography (hardcoded 9-10px values across LibraryPanel.css)
- Stores full browsable content

### Paused
- Waveform premium quality
- Light theme readability
- Phase 2 enrichment scoring tuning

### Later / Opportunity
- Architecture extraction (LibraryPanel, HealthPanel, lib.rs)
- Set Builder full AI redesign (v0.9.5)
- Practice full dual-deck (v0.9.5)
- Apple-style contextual tips system (saved in memory for future)

---

## Risks / Watchouts

1. **Runtime truth > code confidence.** Multiple assumptions were proven wrong during testing. Always verify with the running app before claiming something works.
2. **Token propagation is limited.** Most panels hardcode font sizes instead of using `var(--text-*)` tokens. Global token bumps only affect elements that inherit.
3. **Enrichment file path:** One runtime tag-write error observed. Root cause may be missing file, not code bug — but not proven either way.
4. **Backup restore never runtime-tested.** Confirmation dialog is code-verified but never clicked in the running app. Trust-critical.
5. **Planning drift.** The master fix plan tables were getting stale — reconciled in this session but could drift again. Check the handoff first, not old plan tables.
6. **Light theme is re-enabled but weak.** DJs who toggle to light will see a washed-out experience. The 688 CSS rules exist but many surfaces need local contrast overrides.

---

## Resume Prompt

```
cadence-rust-resume-0403

You are resuming Cadence DJ development from the latest session handoff.

Before doing anything:
1. Read plans/V094-SESSION-HANDOFF-LATEST.md (session state — this is the primary source of truth)
2. Read plans/V094-MASTER-FIX-PLAN.md (grouped root-problem model)
3. Read CLAUDE.md (repo working rules)
4. Read plans/CADENCE-OPERATING-STANDARD.md (operating discipline)
5. Read plans/product-north-star.md (product vision)

Source of truth: the latest local repo, not old summaries or memory.
Planning model: grouped root problems, NOT flat task lists.
Do not follow stale tmux/orchestrator/session files.

Recommended next task: Missing Tags richer correction surface (title cleanup + album art display).
The enrichment backend now has artist/title splitting and artwork URLs from Beatport.
The review UI has improved hierarchy. The next step is connecting these into a richer,
more trustworthy review experience.

Mandatory rules:
- Use the strongest proper tools/skills/MCPs/plugins for every major task
- Use plan mode for broad/architectural/risky/multi-step work
- Propose before major implementation
- Keep the grouped root-problem model
- Do not recreate deleted flat task lists
- Runtime truth matters more than code confidence
- Do not drift into shallow cleanup mode
- If a bigger refactor is clearly the right move, take it
```
