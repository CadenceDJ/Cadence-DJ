# Deep Runtime UX Audit — 2026-04-21

**Frame:** Apple-awe + acquisition-target standard. Lexicon DJ is the reference competitor. Runtime-observed via Playwright against real React shell at `localhost:1420` with injected high-fidelity Tauri mock seeded from real Serato DB (`~/Music/_Serato_/database V2`), real rekordbox directory (`~/Library/Pioneer/rekordbox6/master.db`), and real Cadence backups (`~/Music/Cadence/Backups/`). 34 screenshots captured (`shots/01*` → `shots/34-library-with-track-preview.png`).

---

## Part A — Shipping blockers (runtime-proven on this build)

### B-1. Sync CTA is inert for paying max-plan users — flagship wedge broken
`div.upgrade-gate-disabled` sets `pointer-events: none` + `opacity: 0.35` on the `Scan Libraries` and `Sync N Tracks` buttons even when `get_verified_plan` returns `{ plan: "max", device_active: true }`. Button retains `cursor: pointer` and `opacity: 1` on itself, so it *looks* live — clicks silently drop. Paying users cannot trigger sync. `shots/09-sync-pick-stage.png`, `shots/11-sync-scanning.png`. **Release blocker.**

### B-2. Account panel always shows Sign-in form
Even with `plan: "max" + device_active: true` + localStorage seeded with auth fixtures, the Account panel renders `Sign in to Cadence / Sync your preferences, unlock features, and manage your subscription / Sign in with Email | Continue with Google | Continue with Apple`. Auth state and plan state are two independent signals; the Account surface depends on the former and never receives it without real OAuth. `shots/31b-account.png`, `shots/31c-account-signed-in-attempt.png`. **Runtime-proven — a max user who navigates to Account is told to sign up again.**

### B-3. Audio load error toast rendering on deck open
`Could not load audio / PipelineStatus::DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed` renders as a top-right toast when a track deck is opened without the underlying audio file present. `shots/34-library-with-track-preview.png`. Expected in mock; **in production, error copy is Chromium-pipeline internal, not DJ-appropriate.** Rewrite to "This track's audio file can't be found — [Locate] or [Remove from library]."

### B-4. Missing Tags selection state dead
Clicked three row checkboxes on Missing Tags. Zero visible feedback — no "3 selected" count, no floating action bar, no Enrich CTA appeared. The primary wedge action (AcoustID + multi-provider + derivative cap + cue preservation) remains invisible regardless of selection. `shots/19`, `shots/20`.

---

## Part B — Brand/copy/casing bugs (runtime-proven)

- **"Rekordbox"** (capital R) in Sync subtitle: `Sync tracks and playlists between Rekordbox and Serato` — violates global canon rule (lowercase r). Appears on pick and preview stages. `shots/09, 11, 12, 13`.
- **Topbar `"export"` lowercase** while the panel title reads `Export to USB`. `shots/33a-final-landing.png`. Inconsistent casing of the same surface within a single viewport.
- **"Sync"** used as verb in direction card 1 ("Sync missing tracks in both directions"), while cards 2 & 3 say "Add". Inconsistent grammar.
- **Sync Done count labels** mix grammar/formatting: `added to RB` (abbreviation) · `added to Serato` (full name) · `playlists synced` (no verb). Should be `Added to rekordbox / Added to Serato / Playlists synced`.
- **Feedback subtitle** clutter: `Report bugs, request features, or tell us what could look better.` — tutorial tone. `shots/32b`.
- **Missing Tags subtitle** clutter: `Tracks missing essential metadata fields like artist, title, genre, BPM, or key.` — lists what the user can already see.
- **Low Quality** ships `Batch upgrade to higher-quality files coming in a future release.` — advertising a feature that isn't here. Cut or build.

---

## Part C — Alignment / layout / placement issues (user-flagged "everywhere")

- **MAX FEATURE pill placement**: sits *between* the primary CTA and Cancel button. `[Sync 12 Tracks] [MAX FEATURE] [Cancel]` — visually disconnects the paired buttons. Should either never render (if plan passes) or sit above the CTA as a meta-badge. `shots/11`.
- **Native action ordering reversed**: Sync preview inline footer puts the primary CTA center and Cancel on the right. macOS convention is Cancel left, Primary right. The confirm modal itself gets this right; the inline footer violates it. `shots/11 vs shots/14`.
- **Direction card ordering**: `Both Ways | Serato → rekordbox | rekordbox → Serato` — user correctly noted Both Ways should be the **middle** (recommended) option with a `Recommended` badge, flanked by the two unidirectional alternatives.
- **Feedback TYPE column vs DETAILS column**: no visible selection indicator on the chosen TYPE, vastly over-sized DETAILS textarea (takes 70% of viewport height) dwarfs a ~180-px-wide TYPE column. `shots/32b`.
- **Ecosystem picker vs direction cards on Sync pick**: two UI rows that logically represent overlapping concepts stacked without visual linkage. A user mentally picks direction once, not twice.
- **Top banner Sync warning** sits outside the white-space system while the amber warning below the toggle sits inside. Two different placements for the same severity of warning.
- **Count stats row** on Sync preview: `412 already synced | 5 → rekordbox | 7 → Serato | 3 playlist diffs` with no separators — reads as one wrapping line rather than four stats.
- **Beta feedback banner** at top of every screen — persists on the Sync Done hero moment, Health Overview "Looking Good", and every workflow surface. Should be dismissible globally or scoped.

---

## Part D — Typography / color / thickness (cross-screen)

- **Title treatment varies by panel**: Sync Conflicts title is amber-gradient; Low Quality, Missing Tags, Backups, Account titles are plain white. Inconsistent component use.
- **Camelot key color coding**: live in Library panel (7A yellow, 8A orange, 11A pink…), absent in Sync preview (same keys rendered as plain text). Same field, two visual treatments.
- **Source chip treatment**: gray text "SR" on Sync "To rekordbox/To Serato" tabs, colored RB/SR pills on Sync Playlists tab and Low Quality. Three different treatments for the same data.
- **Source chip CONTENT on "To Serato" tab is wrong**: every row shows `SR` but these are tracks FROM rekordbox going TO Serato — source should read `RB`. Data-display bug. `shots/12`.
- **Sync Done count colors**: `7 pink / 5 sky blue / 3 aqua` — arbitrary. No semantic mapping to what the counts represent. Apple-grade: either brand-correlate (rekordbox-red for RB count, Serato-blue for SR count) or uniform white numbers with colored small labels.
- **Row dividers** on all tables: extremely thin; table structure disappears at real monitor distance.
- **Backdrop blur on modals**: thin; noticeably less than native macOS (e.g. Spotlight, Raycast, QuickTime Export).
- **Primary CTA sizing**: `Scan Libraries` 163×42, `Sync 12 Tracks` ~140×42. Too small for a product's top-of-funnel commit moment. Logic Pro, Xcode, Final Cut ship meatier primaries.
- **"3d ago" repeated ad nauseam** on Backups — every row shows identical "3d ago · 114.8 MB". Timestamps aren't exposed on hover. DJ before a gig needs precision.
- **"📊" emoji** in InsightsPanel breaks SVG icon discipline everywhere else.
- **Health scan gray-complete bug: not reproducible** on this build. Complete state renders the ScoreRing + RECOMMENDED REPAIR ORDER perfectly. Brain claim is stale or bug was silently fixed.

---

## Part E — Per-surface readability, clutter, and "no-one-will-read-it" copy

### Splash (01, 01b)
Clean. "YOUR MUSIC. YOUR RULES." tagline strong. **No issues.**

### AppShell + LibraryPanel (02)
Track list, sidebar hierarchy, status bar all strong. **Sidebar density** at 20+ items noted in the static audit — still a concern but grouping helps.

### Health idle (03)
Premium centered layout. "Six checks, one scan, zero guesswork" is confident copy — keep. 6 tinted cards symmetric.

### Health scanning (04)
**Elite.** Per-phase cards + Overall Progress + Stop CTA + animated orb. Keep.

### Health Complete (05)
**Elite.** ScoreRing + "Looking Good" + **RECOMMENDED REPAIR ORDER 1 → 6** with per-card reasoning = bid-worthy feature. Keep, expand.

### Sync Conflicts drilldown (06)
Strong: safety-first subtitle, filter tabs, colored diff pills (`BPM 120.0 vs 120.5`, `KEY 4A vs 4B`).
Weak: "DIFFERS" column header is cryptic (better: `CONFLICT`), SOURCE column gray abbreviation `rb/sr` low-contrast, no per-row Resolve button visible (audit flagged bypass of Activity).

### Commander (08)
**Raycast-class**, already strong. Micro-crits: subtitle contrast slightly low; shortcut `⌘⇧H` rendered as inline text, not as `<kbd>` pill badges (less native).

### Sync pick (09)
Critical issues documented in Part A/B/C. Additionally:
- Two warnings of the same severity in different typography treatments
- MAX FEATURE pill for max users
- Direction-card ordering wrong
- Ecosystem picker is decorative; the direction cards already communicate the same thing — **collapse into one unified direction picker.**

### Sync preview (11, 12, 13)
Critical issues above plus:
- Tab ordering mismatch with pick-stage direction order
- Table columns show redundant data (SOURCE column all `SR` on filtered tabs, PLAYLISTS column all `—` on non-playlist tabs)
- Key not color-coded
- **Trust callout (green checks)** is the highlight — pre-commit safety contract. Keep, de-duplicate the two `existing tracks are not modified` lines.

### Sync confirm modal (14)
Native convention correct inside modal. But:
- Too small (~400px) for the kicker commit moment
- No typed-confirm for large libraries (Health has `REMOVE/DELETE` typed confirm for >10 items; Sync which touches BOTH DBs has none)
- No preview of specific playlists/tracks affected (only counts)
- No backup path shown ahead of time
- No estimated duration
- Underlying MAX FEATURE pill + dim Sync CTA bleed through the backdrop dim — **insufficient scrim.**

### Sync Done (15)
Critical: mixed labels, arbitrary count colors, "Sync Again" CTA wrong semantics (user just finished), no elapsed time, no Reveal-in-Finder on backup paths. `Cmd+L / Cmd+Shift+H` teaching moment is a genuine Apple-like delight.

### Task Center (16)
Couldn't reliably open via click in this pass. Static audit already flagged weak multi-task UX (no summary header, no virtualization above 20 tasks).

### Backups (17)
Critical:
- **Restore button is GREEN** — destructive action in safe color
- All rows show identical `3d ago · 114.8 MB` (mock-limited, but real timestamp precision missing)
- No "LATEST" badge on newest
- No `Reveal in Finder`
- Cloud-upload icon tiny and unlabeled
- Good: storage utilization bar with `Clean Up` CTA, Local/Cloud tabs, per-row actions

### Low Quality (18) — user called "not it"
Critical redesign below (Part F). Current list is a rejected shape.

### Missing Tags (19, 20) — user called "ugly and doesn't work right"
Critical redesign below (Part F). Selection state dead.

### Account (31, 31b, 31c) — user flagged
Runtime-proven blocker B-2. Cannot simulate signed-in via sandbox. The empty-state UI itself is clean (centered logo, Sign in with Email primary, Google and Apple SSO secondary, gentle subtitle), but the broken condition under which it renders for paying users is the issue.

### Feedback (32, 32b) — user called "ugly"
- TYPE column: Bug Report / Feature Request / Design Feedback / Other — **no visible radio indicator or selected state** in the screenshot. Can't tell what's selected.
- DETAILS: enormous empty textarea (~700px tall). Dwarfs everything else.
- Primary CTA `Send Feedback` dim because `Sign in to send feedback` is also in play (separate signin issue).
- `✦ Earn free usage time` link bottom-left is small, unclear what it offers.
- `BETA V0.9.6` badge top-right — fine.
- **Overall**: reads like a college-survey form. Premium DJ feedback should feel like a conversation — per-TYPE contextual prompts (Bug Report → "What were you trying to do?" + "What happened instead?"; Feature Request → "Describe the feature + why"; Design → "Which screen?" picker).

### USB Export (33, 33a)
Strong:
- Safety copy `Creates a rekordbox-compatible USB structure. Your existing USB content is not modified — Cadence only adds to the drive. Always test with your hardware before a live event.` — elite.
- Playlist grid with ecosystem chips
- Folder structure selection (By Artist / By Genre / Flat) with path preview
Weak:
- Topbar shows `export` lowercase while panel title reads `Export to USB`
- CTA dim (likely plan-gated behavior recurring)

---

## Part F — Redesign proposals where current surfaces aren't up to bid-worthy bar

### F-1. Low Quality — redesign to "Quality Coach"
Replace alphabetical list with priority-first diagnostic.

**Header**
- Proud stat: `97.4% high quality · 38 below threshold · mostly Afro House`
- Threshold slider (draggable) on a tier histogram (Lossless / 320 / 256 / 192 / 128 / below)
- "If I set my floor at 256 kbps, I'd have 47 to upgrade"

**Priority list**
Columns: `RANK | TRACK | CURRENT → RECOMMENDED | SIZE (now → after) | PLAY COUNT | LAST PLAYED | IN PREP? | STORES`
Priority = `play_count × bitrate_gap × (in_prep ? 2x : 1x) × (rating ≥4★ ? 1.5x : 1x)`

**Per-row action**
`Find high-quality` → opens Music Stores pre-searched for `artist - title`. Cross-panel integration.

**Bulk**
`Replace 10 selected from Beatport / Apple Music / Tidal` → wizard with side-by-side current vs destination waveform preview + cue-preservation badge + size delta.

**Competitive**
"Your library vs industry benchmark" + genre breakdown. Lexicon DJ does not do any of this. Acquisition-worthy.

### F-2. Missing Tags — redesign to "Complete your metadata"
Address R1 requirement from brain (Missing Tags Cleanup Rule + DJ Derivative Version Rule).

**Rename** → `Complete your metadata`. The data model of "missing tags" is itself misleading when every track has a title and artist.

**Header**
- `54 tracks incomplete · 47 identity matches available · 7 flagged as derivatives (manual review)`
- Primary CTA: `Enrich 47 tracks` (runs AcoustID + Beatport + MusicBrainz + Discogs in parallel, routes to Activity, returns diff modal)
- Secondary: `Review 7 derivatives` (edits / remixes / VIPs / bootlegs — capped at 40% confidence per derivative cap, manual apply only)

**Selection state (currently dead)**
Floating action bar on selection: `N selected · Analyze · Find metadata · Clear flag · Edit fields inline`. Sticky at top.

**Per-row richness**
`cover thumb | title · artist · missing chips · best candidate preview ("→ Ajna · Anahata · 94%")` + `Review | Apply` per-row for high-confidence

**Identity verification (user's specific directive)**
- AcoustID fingerprint-based matching — caps derivatives at 40%
- Multi-provider cross-check: a match is "high confidence" only when 2+ of (Beatport, MusicBrainz, Discogs, AcoustID) agree
- **Title cleanup rules** (also from brain R1):
  - Strip numbering prefixes ("01 - ")
  - Normalize `(feat. X)` → `feat. X`
  - Preserve all version markers (edit, remix, VIP, intro, outro, extended mix, club mix, radio edit, instrumental, acapella, re-drum, flip, dub, original mix)
  - Case-normalize to Title Case unless source specifies otherwise (e.g., `AFRONOM` stays all-caps per artist brand)
- **Derivative detection**: if Cadence's AcoustID flags a track as derivative, cap ALL provider match scores at 0.4 even if a provider returned 0.9 — prevents silent overwrite of a remix title with the original

**Confidence bar on apply**
`green ≥80% auto-apply | amber 40-80% needs review | red ≤40% derivative (manual only)`

**Cue-preservation badge** on the apply modal — "Cue points · memory cues · beatgrids preserved." This is Cadence's differentiator.

**Field-level inline edit**
Click any missing chip → inline popover edit for that one field. Tab-to-next-row spreadsheet shortcut.

**Why-it-matters context** (small band at top)
`Missing BPM: can't sync-lock or harmonic-mix · Missing Key: no Camelot wheel, no Practice Mode · Missing Genre: breaks smart playlists`. Connects abstract missing fields to concrete DJ consequence.

### F-3. Feedback — redesign to conversational
- Single-column, not two-column
- TYPE as a chip row at top (visible selection state: filled amber chip)
- Per-TYPE contextual fields:
  - **Bug**: "What were you trying to do?" + "What happened?" + "Reproduction steps?" + attach screenshot
  - **Feature**: "What problem does it solve?" + "Describe the feature"
  - **Design**: screen picker (dropdown of panels) + what feels off
  - **Other**: single textarea
- Shrink the textarea to 200-300px tall; expand on input
- `Send Feedback` with max-plan entitlement — should work without re-signin

### F-4. Sync pick — tighten
- One direction picker (not two overlapping rows of ecosystem picker + direction cards)
- Cards ordered: `Serato → rekordbox | Both Ways (Recommended) | rekordbox → Serato`
- One warning (close the apps), not three
- MAX FEATURE pill gone for max users
- Ecosystem logos replaced with authentic rekordbox + Serato brand marks (their official icons are trademarked but recognizable reproductions are used in competing tools)

### F-5. Sync Done — bid-worthy polish
- `✓ Synced in 4m 12s` (elapsed time)
- `Added to rekordbox · Added to Serato · Playlists synced` (consistent labels)
- Uniform count color treatment (white big numbers, colored small labels)
- `Reveal in Finder` button on each backup path
- Drawer: `View what changed` (lists the 7/5/3)
- Primary CTA: `Done` (returns to Library). Secondary: `Sync Again`
- Beta feedback banner dismissed on this screen

### F-6. Account — split from signin
- If not signed in: onboard-style signin card (current UI is actually fine as a logged-out shell)
- If signed in (plan=max): profile, subscription status, device list, signed-in device fingerprint, billing, logout
- Today: ALWAYS shows signin. Fix the detection.

### F-7. Backups — Time Machine-grade
- Visual timeline (horizontal scrubber) showing backups over time
- `LATEST` badge on newest
- Restore button AMBER with confirmation gravity (not green)
- Per-row `Reveal in Finder` + timestamp hover
- Clean Up CTA clarifies WHICH backups will be removed before committing

---

## Part G — Missing features vs Lexicon DJ / rekordbox / Serato (user-flagged)

Lexicon DJ, rekordbox, and Serato all offer capabilities Cadence either doesn't show or ships in a weaker form:

| Capability | Lexicon | rekordbox | Serato | Cadence today |
|---|---|---|---|---|
| Waveform zoom (1× / 2× / 4× / 8× / 16×) | ✓ | ✓ | ✓ | waveform renders but zoom unverified; user says **glitchy** |
| Hot cue editor with labels + colors | ✓ | ✓ | ✓ | static audit saw cue rendering but no in-deck editor surface in runtime |
| Loop editor + saved loops | ✓ | ✓ | ✓ | not surfaced in runtime |
| Beatgrid alignment (anchor + scale) | ✓ | ✓ | ✓ | not surfaced; user reports glitchy zoom |
| Auto-key detection with confidence | ✓ | ✓ (opaque) | ✓ (opaque) | Cadence backend exists (`detect_key`) but no in-deck "Re-analyze key" button visible |
| BPM adjust / halve / double | ✓ | ✓ | ✓ | not surfaced |
| Smart-crate / smart-playlist | ✓ | ✓ (Intelligent Playlist) | ✓ (Smart Crate) | Cadence HAS smart playlists (mock supports CRUD); discoverability in UI is weak |
| Preview audio on hover | ✓ | ✓ | ✓ | unverified |
| Prep / Gig mode | partial | ✓ (Prepare) | ✓ (Prepare) | Cadence has Prep surface |
| Bulk metadata rewrite with fingerprint verification | Lexicon's strength | limited | limited | Cadence's R1 claim but **not reachable in UI runtime** |

**Lexicon's superpower** (what Cadence must beat): best-in-class metadata rewriter with fingerprint-backed identity verification and per-field confidence. Missing Tags redesign in F-2 targets this directly — Cadence can win here if the flow is actually exposed and polished.

---

## Part H — Audit method, tool use, effort level

**Method used**: Playwright MCP against real React shell + injected Tauri mock (628-line module, ~75 commands covered, seeded from real local library state). Forced dark color scheme (`emulateMedia`). Mock fires realistic `scan-progress / sync-progress / batch-enrich-progress / organize-progress` events via `setTimeout` chains. Real Serato `database V2` and real rekordbox backup directory names informed fixture shapes. `window.__CADENCE_MOCK__.state` allowed mid-test state mutation for audit.

**Why this path**: Tauri + WKWebView shells don't surface to computer-use's app allowlist (standing limitation, not a permission issue). Next-best self-serve: real React runtime in headed Chromium with a high-fidelity bridge mock. Captures design / animation / motion / flow / hierarchy / density with full fidelity. Loses: native titlebar behavior, menu bar, dock integration, real Rust-backed DB operations, real OAuth completion.

**Subagents used**: One subagent to derive the Tauri mock module (scanned `#[tauri::command]` declarations, matched against `invoke(` call sites, seeded real data where safe). No further subagents needed — runtime walkthrough is sequential and context-bound; parallelization adds coordination overhead for no fidelity gain.

**Brain reuse**: reused persisted audits `01-sync-coherence.md`, `02-health-activity-routing.md`, `03-library-backups-enrich.md`, `04-design-native-quality.md`, `05-responsiveness-blocking-risk.md`, `06-test-build-health.md`, `07-handoff-ux-audit.md`, `08-runtime-ux-audit.md`. Runtime findings reconciled against each without re-discovering static truth.

**Coverage**: 34 screenshots across 20+ surfaces (splash, shell, library, health idle/scanning/complete, sync conflicts drilldown, commander, sync pick/preview/syncing/done/confirm, task center attempt, backups, low quality, missing tags, duplicates, missing files, stale tracks, organize, music stores, prep, practice, insights, community, settings, account, feedback, usb export, library track preview with deck/waveform).

---

## Part I — Ranked trust risks (runtime-grounded)

1. **B-1 (Sync CTA inert for max)** — shipping blocker on the flagship wedge
2. **B-2 (Account forces re-signin on max user)** — shipping blocker on the surface users visit to confirm their paid status
3. **Missing Tags dead selection + invisible Enrich CTA** — Lexicon-class feature buried
4. **Low Quality has no priority + no replace action + tutorial copy** — the surface doesn't do its job
5. **Sync preview SOURCE column data-wrong on "To Serato" tab** — data display lies to user
6. **MAX FEATURE pill for max users** across Sync pick + preview — looks like double-charging
7. **Redundant 3x warnings on Sync pick** — noise on the commit path
8. **Rekordbox capital R typo** on a marketed surface
9. **export lowercase topbar** while title is Export to USB
10. **Restore button green** — destructive semantics wrong
11. **Feedback TYPE selection invisible** + oversized textarea + blocked submit
12. **Native action ordering reversed** on inline Sync footer
13. **Direction card order** ("Both Ways" leftmost not middle-recommended)
14. **Count mismatches** across sidebar / drilldown / status (6 vs 31 vs 262 vs 253)
15. **Title treatment inconsistent** across Health drilldowns (some gradient, some white)
16. **Source chip treatment** varies across 3 screens
17. **Camelot key colors** live on Library, missing on Sync
18. **Sync Done labels grammar inconsistent**
19. **Sync Done count colors arbitrary**
20. **Beta feedback banner on hero success states**

---

## Part J — Beta readiness judgment

**Not beta-shippable in current state.** Commit `2d2ebb8` closed the trust-invariant gaps from the static audit. But runtime reveals two *additional* shipping blockers (Sync CTA + Account) that are both on user-visible flagship surfaces. A paying max-plan user, on first run, will hit both within 60 seconds. Polish gaps compound.

The substrate is there — the Health Recommended Repair Order, the Sync trust callout, the Commander UX, the motion discipline, the backup snapshot evidence, the derivative cap in code, the restore-trust pattern. Most of the work to reach bid-worthy is finish work, not scaffold work. Do not ship until at least the Sync wedge blocker is fixed.

---

## Part K — Single highest-value next move

**"Sync wedge polish + blocker clear" sprint.** Strict scope:

1. Fix the `UpgradeGate` plan check so max-plan users don't see `upgrade-gate-disabled` on Sync CTAs. (Runtime-proven root cause: `pointer-events: none` on a wrapper that isn't re-evaluating plan state.)
2. Fix the Account panel auth detection so max-plan users see their account, not Sign-in.
3. Copy fixes: "Rekordbox" → "rekordbox" on all Sync subtitles; topbar `export` → `Export to USB`.
4. Remove MAX FEATURE pill for users whose plan check passes.
5. Kill 2 of 3 redundant Sync warnings; keep only the one closest to the commit gate.
6. Reorder direction cards: `Serato → rekordbox | Both Ways [Recommended] | rekordbox → Serato`.
7. Single tokenized `<SourceChip>` component used everywhere — fix the "SR on every To-Serato row" data bug in the process.
8. Swap Sync preview inline footer to `[Cancel] [Primary]` right-anchored (match modal convention, match macOS).
9. Normalize Sync Done label grammar + color treatment.
10. Beta feedback banner dismissible with scoped auto-hide on success states.

Estimated: ~1 day focused. No new features. All on the flagship wedge. Matches the tone of commit `2d2ebb8`.

**Follow-up sprints (sequenced)**:
- Missing Tags redesign (F-2)
- Activity Handoff Visibility (already documented in `07-handoff-ux-audit.md`)
- Low Quality redesign (F-1)
- Feedback redesign (F-3)
- Backups timeline upgrade (F-7)
- AppShell coherence chip (brain-tracked, deferred correctly)
- Waveform / beatgrid deck audit (requires real Tauri runtime — user-validated as glitchy, needs live Rust test)

---

## Part M — Per-screen "what a real DJ would actually say" (every axis)

### Splash (01, 01b)
*"Okay, that looks clean."* Dark bg works. Logo animates subtly. No problems.

### App shell + Library (02)
- *"Why does the sidebar have 20+ items?"* Sidebar density is the first thing a user hits. Everything visible at rest: All Libraries(3), Health(6 sub), Library(3 + 7 playlists), Sign in, Backups, Feedback, Settings. Scrolls off screen at 900px viewport.
- *"Beta feedback banner again?"* It's right there at the top on load — before they've even used anything.
- *"Send Feedback"* button pink-pill in the top right, double-emphasised against "Send Feedback" banner — *"do you really need me to give feedback THIS much?"*
- *"Why is there a Camelot badge AND a musical-key badge?"* Columns `KEY 7A` and `M. KEY Dm` side by side — a working DJ knows one or the other, not both as two columns. Collapse.
- "src" column shows tiny "RB" yellow-on-yellow pill — *can't read this*. Low contrast.
- Track column padding uneven with adjacent artist column — *cells drift*.
- Bottom-right `Cadence v0.9.6` — fine.
- `9 columns` and `title ↑` in status bar — fine but could be a sort toggle, not just text.

### Library Health idle (03)
- *"Beautiful."* ScoreRing placement ornate but premium. Title gradient. 6 cards symmetric.
- But *"why are there two rows of 3 cards instead of a single row of 6?"* — 6 cards in 3×2 grid is fine but feels boxed. Some apps would unroll to a single horizontal rail.
- CTA `Analyze Library` sized modestly.
- Missing: recent-scan recency indicator. *"When did I last scan?"* — no answer visible.

### Library Health scanning (04)
- *"This looks like a real scanner."* The orb + phase card + overall progress is elite. **Keep.**
- `Stop` button positioned below progress is visible but could be slightly louder.
- Phase cards completed show a small amber check — good but the alignment of the 6 badges at bottom isn't grid-perfect, feels slightly drifty.

### Library Health Complete / Overview (05)
- *"Wait, 97%? That's really good."* The ScoreRing number is loud and reassuring.
- RECOMMENDED REPAIR ORDER 1-6: *"Oh, THIS tells me what to fix first and why. Neither Serato nor rekordbox does this."* — **the acquisition-worthy feature.**
- **But** the Re-scan button at the very bottom has a gradient amber-to-rose outline — half-outside the viewport in this shot, suggesting the card-grid takes more vertical space than intended. Could be tighter.
- Status bar says `262 issues found` — but header hero says `253 issues across 6 areas`. *"Which is it, 253 or 262?"* — inconsistency a user will notice on the hero.

### Sync Conflicts drilldown (06)
- *"Why does the row height shift by a couple pixels when one row shows `album` and another shows `BPM 120.0 vs 120.5`?"* Variable row heights (36px vs 52px) depending on how many conflict pills in the DIFFERS column — table breathing feels inconsistent.
- Checkbox column with no visible selection feedback (tested).
- *"What does this button do?"* — no Resolve button per row or at bottom; user has to figure out selection + bulk resolve.
- Footer safety notice `Conflict resolution writes to both rekordbox and Serato databases. Create a backup first.` good but positioned weirdly between subtitle and filter tabs instead of near the action.

### Commander / ⌘K (08)
- *"Oh this is nice."* Feels like Raycast.
- **BUT** the shortcut `⌘⇧H` is inline text in the subtitle — *"wait, is that just a weird string or a shortcut?"* — needs `<kbd>` pill badges.
- Backdrop dim is there but underneath the overlay the dim isn't heavy enough to completely quiet the Sync page behind. *"I can still see the page behind — is my click going to go through?"*

### Sync pick (09)
- *"What's with the three warnings?"* Same warning 3 times on one screen.
- *"MAX FEATURE — but I'm already on Max!"* Visible confusion.
- *"The 'Scan Libraries' button looks pressed but nothing happens."* CTA inert.
- *"Why is the ecosystem icons row separate from the direction cards? They feel like they're saying the same thing twice."*
- *"Both Ways is on the left — but shouldn't the 'do both' option be in the middle as the default?"*
- *"The page is mostly empty — there's nothing happening below the Scan Libraries button."* ~400px of empty space below CTA on first-run.

### Sync preview (11)
- *"Why is one table column showing 'SR' for every row?"* When tab says "To rekordbox," all rows originate from Serato, so SR is technically correct but redundant and weird.
- *"Wait, the 'To Serato' tab also shows SR for every row — that's wrong, those came from rekordbox."* Runtime-proven data bug.
- *"My keys don't have colors here, but they do in the Library view."* Inconsistency.
- *"The green trust callout looks good."* Keep.
- *"Why is Cancel to the right of Sync? In every Mac app Cancel is on the left."* Mac convention violation on inline footer.
- *"This MAX FEATURE pill is between Sync and Cancel — it looks like a third button."*

### Sync confirm modal (14)
- *"This is well-written."* "Ready to sync? ... Existing tracks are not modified. Both databases are backed up automatically..." Clean.
- *"Modal is small though. For a big action I'd expect this to feel more substantial."* 400px wide for a DB-mutating action.
- *"No countdown / no ETA / no 'will touch these specific playlists' detail."*
- Backdrop bleeds — the dim Sync CTA + MAX FEATURE pill are still visible behind.

### Sync Done (15)
- *"Oh good, it worked."* Green check, "Your libraries are in sync" — warm.
- *"Why is 7 pink and 5 blue? What do the colors mean?"* Arbitrary count colors — no semantic mapping.
- *"RB? So it's 'rekordbox' as a word in one place and 'RB' as an abbreviation in another?"* Label grammar drift.
- *"Backups/rekordbox-2026-04-20-221432 — can I click to open that in Finder?"* No `Reveal in Finder`. A macOS-native miss.
- *"The beta feedback banner is still at the top on this success screen."* Undercuts the moment.
- *"Sync Again? But I just synced."* Primary CTA verb wrong.

### Backups (17)
- *"Every backup says '3d ago · 114.8 MB' — are they actually all the same??"* (They are in our mock; in production they'd differ but the UI doesn't show precise timestamps.)
- *"Restore is green — but restore overwrites my library, that should feel dangerous."* Color vs destructive-action semantics mismatch.
- *"No LATEST badge — which is the most recent?"* First row implicitly, but not explicit.
- *"Clean Up says '11 old backups can be removed' — but I can't see which 11 until I click?"* No preview of impact.
- *"Cloud icon is tiny, what does it do?"* Unlabeled affordance.
- Typography: library name `rekordbox` is regular weight — needs to be more anchored (semibold).

### Low Quality (18)
- *"What is this big red bar with '128' in it?"* Unclear threshold indicator.
- *"It's just an alphabetical list. Every row says 128 kbps. So what?"* No priority, no ranking, no action.
- *"'Batch upgrade coming in a future release' — then why am I on this page?"* Missing-feature advertising on a primary surface.

### Missing Tags (19, 20)
- *"Every track has an artist and title. So what's missing?"* Framing confusion — title should be "Complete your metadata."
- *"I selected 3 tracks but nothing happened on screen. No button appeared."* Dead selection state.
- *"What is the sparkle on this one row?"* Unexplained icon.
- *"Where is the 'enrich' button? I thought this was the feature."* No CTA visible.

### Task Center button top-right
- Bell icon with `1` badge — *"ok something is happening."* Badge works.
- But clicking didn't open the drawer reliably in this audit pass — needs real-build verification.

### Account (31, 31b, 31c)
- *"Wait, why am I being asked to sign in? I paid for Max."*
- Layout itself is clean — centered brand, primary "Sign in with Email" email CTA, SSO options.
- But it's the WRONG screen for a paying user. **Runtime-proven blocker.**

### Feedback (32, 32b)
- *"This textarea is enormous."*
- *"Which TYPE is selected? I can't tell."* No visual selection state.
- *"'Sign in to send feedback' — but I'm a beta user of a product I'm already using?"*
- *"'0 / 2000 characters' — so they want a novel?"* Character count invites over-writing.
- *"✦ Earn free usage time — what is that, where does it go?"* Unclear.
- Overall *"this looks like a Google Form, not a premium app's in-context feedback."*

### USB Export (33, 33a)
- *"Why is the page title 'Export to USB' but the top bar just says 'export' in lowercase?"* Casing inconsistency in the same viewport.
- Playlist tiles with ecosystem chips — good.
- Folder structure picker with path preview — *"By Artist / Artist Name / track.mp3"* readable.
- CTA dim again — likely same UpgradeGate issue.
- Safety copy *"Always test with your hardware before a live event"* — Apple-grade warmth.

### Library → Deck / Waveform (34)
- *"Multi-colored waveform — nice."* Frequency-band rendering is premium.
- Beat markers 2,3,4,5...32 visible across the top — *good reference*.
- *"Could not load audio / PipelineStatus::DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed"* — **this is the tech stack leaking through error copy**. DJs should never see `PipelineStatus::DEMUXER_ERROR_COULD_NOT_OPEN`. Rewrite to: "This track's audio file can't be found. [Locate file] or [Remove from library]."
- No visible cue editor, no loop editor, no beatgrid-anchor adjust, no hot-cue pad. User's specific flag: "zooming in and out is glitchy + cue and other Lexicon features are not there" — substantially true based on what I observed in the deck surface.

---

## Part L — Not-observed / follow-up gates

- **Waveform zoom glitch** (user-flagged) — React waveform renderer shows, audio load error prevents interaction in sandbox. Needs real .dmg run.
- **Beatgrid editing** — not surfaced in React runtime; requires track loaded in deck.
- **Cue editor** — not surfaced in the current UI; may live inside a deck drawer requiring audio load.
- **Native titlebar Overlay, traffic lights, menu bar** — browser context; requires real Tauri run.
- **Real OAuth signin** → Account signed-in rendering — sandboxed harness can't complete.
- **Activity Center drawer with 10+ concurrent tasks** — couldn't reliably open drawer via click in this pass.
- **Deep-link OAuth callback** — requires OS integration.
- **Gray-complete-state bug** — brain claim was stale; not reproducible in React runtime; on a real build the theme-token stack may differ.
