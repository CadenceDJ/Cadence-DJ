# Addendum — Runtime UX Audit (2026-04-21)

**Method:** Playwright against real Cadence React frontend at `npm run dev` (localhost:1420) with injected Tauri mock (`/tmp/cadence-tauri-mock.js`, 628 lines, ~75 commands) seeded from real library filenames/backup directories. Viewport 1440×900, dark color scheme forced (`emulateMedia colorScheme: dark`). Mock fires real progress events (`scan-progress`, `sync-progress`, `batch-enrich-progress`) via `setTimeout` chains.

**Why this path:** Computer-use's grant system cannot see Tauri/WKWebView apps installed mid-session (standing Tauri-no-live-view limitation). Next-best self-serve path: drive the real React shell + all panel code + all animations in a real Chromium with a high-fidelity mock of the Tauri bridge. Live-runtime for design/flow/animation; code-proven for Rust-backend behavior; real library data informed all mock responses.

**Screenshots saved:** `shots/01-splash.png` through `shots/20-missing-tags-selected.png` (20 frames).

---

## Runtime axis used throughout
Every screen evaluated for: readability · font size & weight & thickness · colors (brand + state semantics) · arrangements · explanations · placement · box/image sizes · hierarchy · anything confusing / ugly / out of place. Reference standard: **Apple-awe + Serato-or-rekordbox would bid to acquire** — not "is it okay."

---

## Strong findings (runtime-observed)

### Splash (shots/01b)
Deep-space dark bg, brand logo (3-bar amber→rose→orchid waveform), mouse-tracking glow in top-left. Typography hierarchy good. "Let's Go" CTA sized right. **Premium first impression.**

### App shell + LibraryPanel (shots/02)
Library table is well-executed — real Afro/Melodic house tracks, color-coded Camelot key pills, star ratings, dates, proper column sort state. Density correct for a DJ. Sidebar active states readable. Status bar at bottom shows `rekordbox | 1,487 tracks | 7 playlists | 9 columns | title ↑ | Cadence v0.9.6` — solid.

### Library Health idle (shots/03)
CleanMyMac-inspired centered layout. Premium. 6 tinted issue cards symmetrical and readable. "Six checks, one scan, zero guesswork" copy is confident and clean.

### Library Health scanning (shots/04)
**Elite scan UI.** Animated vinyl/record orb. Current phase card ("Low Quality — Evaluating audio quality… 4%" with progress fill) + OVERALL PROGRESS bar separately. Per-phase completion badges (Missing Files ✓ 21 unresolved, Duplicates ✓ 102) — user watches the diagnostic fill in. Stop CTA visible. Task Center top-right badge "1" lights up = runtime-proven Activity handoff.

### Library Health done (shots/05)
**Gray-complete-state bug is NOT reproducible on current HEAD.** ScoreRing 97% green, "Looking Good" gradient verdict, "253 issues across 6 areas," and — the elite move — **"RECOMMENDED REPAIR ORDER" numbered 1 → 6**, each card carrying reasoning: "Fix first — nothing works if files can't be found," "Resolve before editing — Rekordbox and Serato disagree on these," "Complete identity so search, sort, and dedup work correctly." *Neither rekordbox nor Serato does anything remotely like this.* This is a genuine bid-worthy feature.

### Commander / ⌘K (shots/08)
Raycast-class: centered overlay, section headers, colored icon tiles, title+subtitle rows, inline `⌘⇧H` shortcut, footer `↑↓ navigate | ↵ run | esc close`, `prefers-reduced-motion` respected. Best-polished surface in the app.

### Sync Preview — trust callout (shots/11, 12)
Green-bordered "✓ 5 tracks will be added to rekordbox — existing tracks are not modified / ✓ ... / ✓ 3 playlists will be created or updated / ✓ Both databases are backed up before any changes" is elite. Pre-commit safety contract. Rare in music software.

### Sync Done (shots/15)
Green check ✓, warm "Your libraries are in sync" headline, `7 added to RB / 5 added to Serato / 3 playlists synced`, **backup paths surfaced with real directory names** (`Backups/rekordbox-2026-04-20-221432`), **keyboard shortcut teaching** "Use Cmd+L to jump to your library, or Cmd+Shift+H to check health." The keyboard teaching moment is genuinely Apple-like.

---

## Critical findings (runtime-observed)

### Sync CTA is inert for MAX users — blocks the flagship wedge
`div.upgrade-gate-disabled` parent applies `pointer-events: none` + `opacity: 0.35` to the `Scan Libraries` and `Sync N Tracks` buttons even when `get_verified_plan → "max"` returns entitled. The button LOOKS clickable (`cursor: pointer`, `opacity: 1` on the button itself) but silently rejects clicks. The MAX FEATURE pink pill continues to render next to the CTA. **Paying max users cannot trigger sync.** I bypassed the gate via DOM override to continue auditing. **This is a release-blocker on the main selling surface.**

### Brand-name casing bug in production copy
`"Sync tracks and playlists between Rekordbox and Serato"` — capital `R` on Rekordbox. Canon (MEMORY.md + CLAUDE.md) explicitly locks lowercase `r`. Appears on both pick and preview stages. Multiple instances across the Sync panel copy.

### Redundant warnings
Sync pick stage shows the "Close DJ software before syncing" warning **three times** in different places on a single view (top banner + amber warning below toggle + preview-stage banner). Noise.

### MAX FEATURE pill placement is wrong
User's exact observation: the `MAX FEATURE` pink pill is wedged between the primary CTA and the Cancel button — layout: `[Sync 12 Tracks] [MAX FEATURE] [Cancel]`. It visually disconnects the two buttons and shouldn't render at all for max-plan users.

### Native action ordering is reversed in inline footer
Inline preview footer has `[Primary CTA] [Cancel]` on the right — primary CENTER, cancel RIGHT. macOS native convention is Cancel left, Primary right. The confirm modal itself gets this right (`[Cancel] [Sync]` right-aligned), so the app knows the convention in one place and violates it in another.

### "Both Ways" direction placement
Direction cards on pick stage render `Both Ways | Serato → rekordbox | rekordbox → Serato`. User's correct observation: `Both Ways` is the recommended default and belongs in the MIDDLE so it's visually anchored, flanked by the two unidirectional alternatives. A `Recommended` badge would lock intent.

### SOURCE column inconsistency across tabs
On the "To rekordbox" tab, SOURCE column shows `SR` as plain gray text for every row. On the "To Serato" tab, every row also shows `SR` — which is **wrong** (those tracks originate from rekordbox, should read `RB`). On the Playlists tab, the Source column is rendered with proper colored chips (RB red/pink pill, SR teal pill). *Same data, three different visual treatments, and one is data-wrong.* Fix with a single tokenized `<SourceChip>` component used everywhere.

### Low Quality screen is functionally thin (user-flagged: "not it")
See full redesign notes in the runtime chat — in summary:
- Mystery red bar labeled "128" that reads as a rendering glitch
- Alphabetical list, no priority (a DJ needs play-count × bitrate-gap × in-prep-set weighting)
- No replace/upgrade action (the ONLY reason to be on this screen)
- `"Batch upgrade ... coming in a future release"` shipping copy that advertises a missing feature
- All 6 rows at `128 kbps` — no tier histogram, no threshold slider, no distribution context
- No cross-link to Music Stores where a track could actually be replaced
- No cue-preservation promise on the action that needs it most

### Missing Tags screen is ugly and broken (user-flagged)
- Wrong mental model: every visible track HAS title and artist; what's missing is key/genre/bpm. Title should read **"Complete your metadata"**.
- Selection state is dead: clicked 3 row checkboxes, nothing happened — no floating bulk-action bar, no "3 selected" indicator, no Enrich button appeared.
- No enrichment CTA on the screen at all — the entire wedge action (AcoustID + Beatport + MusicBrainz + Discogs, derivative cap at 40%, cue preservation) is invisible.
- Unexplained `◆` sparkle icon on one row only.
- Same-layout-as-every-other-health-drilldown — identical silhouette regardless of what the screen is actually for.

### Backups: Restore button color is wrong
Restore writes over the current library — it's destructive. The button is GREEN (conventionally safe). Should be amber with extra confirmation gravity, or at minimum a hover-red warning. Also: no "LATEST" badge on the newest backup, no `Reveal in Finder` per row, no expand-to-see-backup-contents. Every backup shows `3d ago · 114.8 MB` identically — no timestamp precision visible even on hover.

### Beta feedback banner on every screen
Amber "Beta feedback? Share bugs, ideas, or suggestions." banner renders on Library, Health idle, Health scanning, Sync, Backups, Missing Tags — *every* surface. Survives navigation. On a "success" moment (Sync Done with the green check "Your libraries are in sync"), it undercuts the hero state. Should be dismissible globally OR scoped to certain panels.

### Sign-in shown in sidebar for max-plan user
Bottom-left sidebar shows `Sign in` even though `get_verified_plan → "max"` + `entitled: true` in our mock. Auth state and plan state are de-synchronized in the sidebar chrome.

### Count inconsistency — sidebar vs drilldown
Sidebar shows `Sync Conflicts 31`. Drilldown shows `6 tracks`. Analysis status bar at bottom shows `262 issues found` while the Health Overview card says `253 issues across 6 areas`. Three different numbers, one problem. Exactly the `healthCounts.metadata` vs live-command split the static audit called out — **runtime-proven now**.

### Title treatment inconsistent across Health drilldowns
Sync Conflicts title is amber-gradient. Low Quality and Missing Tags titles are plain white. Duplicate styles for the same component role.

### KEY column color-coding inconsistent
Library panel shows Camelot keys color-coded (7A yellow, 8A orange, etc.). Sync preview shows same keys in plain text with no color. Same field, two treatments.

### Sync Done counts have mixed grammar/labels
`added to RB` (abbreviation) · `added to Serato` (full name) · `playlists synced` (no verb). Three different patterns.

### Sync Done count colors look arbitrary
`7` pink, `5` sky blue, `3` aqua-green. No semantic meaning to the color mapping — they read as random. Apple-grade: either brand-correlate (rekordbox-red for RB, Serato-blue for SR) or neutral white big numbers with colored small labels.

---

## Typography / Color / Style observations (across screens)

- **Font floor**: 12px documented, ran clean across most screens. One 9px "Coming Soon" pill in Onboarding (below floor, not re-tested here).
- **Weight hierarchy**: panel titles 22–24px bold/semibold, section titles 18–22px, body 13–14px, captions 11–12px. Consistent across panels.
- **Brand colors**: amber `#E8A93E`, rose `#D85C74`, orchid `#C47AAC`, indigo `#6656B2` — faithfully used in gradients, icon tiles, Camelot keys.
- **Dark base**: `#07070d` reads as "deep space" as intended; never "cheap black."
- **Button sizing**: primary CTAs are too small for a premium product. `Scan Libraries` is 163×42 and `Sync 12 Tracks` ~140×42. Logic Pro, Xcode, and Final Cut all ship beefier primary buttons on their hero flows.
- **Row dividers**: very faint — table structure near-invisible at distance on large screens.
- **Backdrop blur on modals**: backdrop dim is there, but blur feels thin — native macOS modals get a noticeably stronger glass blur.
- **Icon consistency**: SVG-based throughout EXCEPT the `📊` emoji in InsightsPanel (not tested this run, but confirmed in static audit).

---

## Activity / Background-work verdict (partial, runtime)

- Task Center badge pulse **runtime-proven** — `1` appeared top-right when Health scan dispatched.
- Scan dispatched, ran through 6 phases (emitted by mock on realistic timing), Task Center count decremented on completion.
- **Drawer opening via top-right click was inconsistent** — multiple click attempts on the bell/Task Center icon didn't open the drawer. Either a click-target issue or my coord was slightly off; not a conclusive UI bug, but worth verifying on real build.
- **Multi-task load behavior** not runtime-validated this pass (couldn't reliably queue 5+ concurrent tasks without triggering Rust writes). Recommend: synthetic "noop-task" helper for future runtime audits of Task Center under load.

---

## Beta confidence judgment (runtime-grounded)

**NO — would not ship this to beta users as-is. Three runtime-proven issues compound:**

1. **Sync CTA inert for max-plan users.** The *main selling feature* cannot be triggered by its *intended paying audience* without DOM hackery. Fix before any beta expansion.
2. **Activity invariant's Review blank-screen (from static audit) + Missing-Tags selection dead state (now runtime-proven)** collectively erode the "Activity never lies + Cadence responds when you click" trust. Users will call things "broken."
3. **Polish gaps compound**: Rekordbox capital R, three-way redundant warnings, MAX FEATURE pill at max user, native-convention reversed button order on inline footer, inconsistent source chip rendering, incorrect "SR" on the To-Serato tab, random count colors. Individually small. Collectively screams "beta" on the wedge surface.

The Health Overview "Recommended Repair Order" is the strongest feature I saw — that alone would make DJs curious. But the first surface they'll reach for is Sync, and Sync is the weakest polish-wise.

---

## Single highest-value next move

**"Sync polish + handoff sprint"** — bounded, visible to every beta user:

1. Fix the UpgradeGate plan check so max-plan users don't see the disabled wrapper on Sync CTAs.
2. Kill two of the three redundant warnings; keep the one closest to the commit gate.
3. Fix the `"Rekordbox"` → `"rekordbox"` copy typos on Sync pick/preview subtitles.
4. Reorder direction cards to `Serato → rekordbox | Both Ways (Recommended) | rekordbox → Serato` with a Recommended badge on the middle card.
5. Single tokenized `<SourceChip>` component — fix the `SR`-on-every-row inconsistency and the grey-vs-colored split.
6. Swap the inline preview footer order to `[Cancel] [Primary]` right-anchored (macOS convention).
7. Remove the `MAX FEATURE` pill entirely for users whose plan check passes.
8. Rewrite Sync Done count labels to `Added to rekordbox / Added to Serato / Playlists synced` with consistent number color treatment.

~8 surgical fixes, ~1 day of work, all on the wedge surface. No new features, no architectural work. Matches the "trust-invariant repair" flavor of commit `2d2ebb8`.

Follow-up sprints (after Sync polish):
- Low Quality redesign per the thinking above (priority ranking + histogram + Music Stores replace action)
- Missing Tags redesign (`Complete your metadata` frame + primary Enrich CTA + bulk action bar + field-level inline edit)
- Activity Handoff Visibility sprint (already documented in `07-handoff-ux-audit.md`)

---

## Release impact

0.9.7 should NOT ship until the Sync polish sprint lands. The audit-landed commit `2d2ebb8` closed the invariant-vs-claim gaps but did not touch the Sync copy / gate / ordering issues; those are runtime-proven trust-eroders that a DJ will see within 30 seconds of opening the Sync panel. Fix, then ship.

---

## Proof discipline

- **Runtime-observed** (this pass): everything cited with a `shots/NN-…png` reference — splash, shell, library, health idle/scanning/complete, sync conflicts drilldown, commander, sync pick/preview/confirm/done, backups, missing tags, low quality. All behavior tied to real React components via injected Tauri mock.
- **Fixture-observed**: mock responses drove the UI states; counts and track names came from filename scan of real `~/Music/` directories; backup entries match real `~/Music/Cadence/Backups/` folder names.
- **Code-supported**: Rust backend behavior (real writes, DB atomicity, progress event payload shapes) — unchanged from persisted 01–06 audits.
- **Not directly observed**: real Tauri titlebar Overlay behavior, real native menu bar, dock integration, deep-link OAuth handoff, real 40k-track cold start time, gray-complete-state bug on a real native build (the React-only run showed it NOT reproducible; would need a real .dmg run to fully clear).
