# Feature Upgrades & Additions

Ranked by **leverage = (user value + business/buyout value) / (complexity × risk)**. No fluff, no fluff features. Each: **what · why · cost · timing · risk**.

---

## Tier 1 — High-leverage, ship within 0.9.7 → 1.0

### 1. Export Diagnostics (1-click bundle)

**What:** `Settings → Export Diagnostics` writes a redacted JSON: app version, OS, library counts, last 50 task records, last 20 console errors, build SHA, recent IPC error patterns. Save to `~/Music/Cadence/diagnostics/<timestamp>.json`. Optional "Reveal in Finder" follow-up.

**User value:** beta users can reply to a feedback request with a real artifact instead of screenshots. Pre-gig DJs can capture problem state without taking the laptop to a developer.

**Business value:** beta velocity multiplies. Investor diligence (post-incident review demos) needs this.

**Cost:** ~1 day. Lives next to `FeedbackPanel.tsx`.

**Risk:** very low. Read-only of internal state.

**Timing:** **0.9.7 should-fix.**

---

### 2. Activity nav-item dot + needs-review toast

**What:** When `markNeedsReview` fires, set a 6px dot on the relevant sidebar nav item AND show a one-time non-modal toast at the bottom of the active panel: "3 sync conflicts need review · Open Sync."

**User value:** review tasks no longer go silent; user has a discoverable action even when Activity drawer is collapsed.

**Business value:** trust contract is that Cadence surfaces what needs attention. This closes the gap.

**Cost:** ~0.5 day. Lives in `useTaskCenter.ts` + `AppShell.tsx` nav rendering.

**Risk:** low. Cosmetic.

**Timing:** **0.9.7 should-fix.**

---

### 3. Pre-Sync trust band

**What:** Mirror Export's pre-export trust band on Sync Pick. Show: target library name, track count diff, conflict count, "Backup created automatically before write." Single 64px row above the Sync tab list.

**User value:** the pre-gig DJ knows exactly what's about to happen before the commit.

**Business value:** sync trust is one of the highest stakes claims Cadence makes; this is the moment-of-truth UX.

**Cost:** ~0.5 day.

**Risk:** low. Read-only.

**Timing:** **1.0 should-fix.**

---

### 4. Backup empty-state + zero-library copy

**What:** When `count === 0`, show empty state: "No rekordbox or Serato library found to back up. Connect one in Settings." Don't toast success.

**User value:** small but loud trust win. First-time users without a connected library don't get a false success message.

**Business value:** backup trust is non-negotiable.

**Cost:** ~10 lines.

**Risk:** none.

**Timing:** **0.9.7 should-fix.**

---

### 5. Quality Coach undo (lastApply)

**What:** Mirror Duplicates' `lastApply` localStorage pattern in Quality Coach Replace flow. After Replace: "Undo last replace?" button for 30 seconds in the Activity completion banner.

**User value:** consistent recovery across destructive surfaces. DJ can recover from a wrong-track replace.

**Business value:** trust consistency.

**Cost:** ~0.5 day.

**Risk:** low (replace already does backup-before-write at Rust level).

**Timing:** **1.0 should-fix.**

---

## Tier 2 — Mid-leverage, candidate for 1.0

### 6. Cmd+Shift+F quick-feedback popover

**What:** Global hotkey opens a quick popover with "Bug · Idea · Praise" tap, single body field, attached current panel + last 5 Activity events as context.

**User value:** under pre-gig pressure, the DJ can capture a thought without breaking flow.

**Business value:** beta loop velocity; signal-rich feedback.

**Cost:** ~0.5 day.

**Risk:** low.

**Timing:** **1.0 should-fix.**

---

### 7. Library Health "Repair All" guided run

**What:** "Run a full repair pass" CTA on Health Overview. Sequentially: scan → batch-relocate (where confident) → enrich-safe-matches → flag duplicates for review → quality coach (skipped, opt-in) → done hero. All Activity-routed; user can pause/cancel.

**User value:** first-time-user "make my library healthy in one click" path. Today this requires manually navigating each drilldown.

**Business value:** marketing demo moment. "One click and your library is healthy."

**Cost:** ~3 days. Reuses existing per-drilldown flows; new orchestration.

**Risk:** medium. Sequencing + Activity fan-out + cancel handling.

**Timing:** **1.0 should-fix.** Headlines the 1.0 release.

---

### 8. Smart waveform-derived background

**What:** Onboarding Step 1 background and "between sessions" splash background derive from a sample waveform (or first-loaded user track). Subtle, calm, branded.

**User value:** premium first-impression moment that's also DJ-native.

**Business value:** the Apple-bar argument needs visual proof, not just code.

**Cost:** ~1.5 days. Lives in `Onboarding.tsx` + new `WaveformBackground.tsx`.

**Risk:** low. Decorative.

**Timing:** **1.0 should-fix.**

---

### 9. Library "What changed" drawer

**What:** Right-side drawer on the Library panel showing the last 30 days of library changes — added tracks, edited metadata, missing/restored, duplicates resolved, syncs run. Each event one line, click-through to source.

**User value:** the DJ sees what Cadence has been doing for them.

**Business value:** sticky engagement; shows ROI of running Cadence in the background.

**Cost:** ~3 days. Backed by the Activity history + a new "library timeline" event log.

**Risk:** medium. Storage + UI surface.

**Timing:** **1.0 should-fix.** Major.

---

### 10. Cross-library coherence preview hover

**What:** Hover the LibraryCoherenceChip → quick popover: "12 tracks to push to Serato · 3 to pull to rekordbox · 2 conflicts." Click to commit to the Sync view.

**User value:** lower-friction confidence-check before opening Sync.

**Business value:** small repeated UX win.

**Cost:** ~0.5 day. Reuses existing sync preview API.

**Risk:** low.

**Timing:** **1.0 should-fix.**

---

## Tier 3 — Strategic / post-1.0

### 11. Practice Mode deck integration

**What:** Practice Mode panel becomes a real two-deck rehearsal surface — load tracks from library, simple crossfade, BPM/key match feedback, no real audio output (silent practice for harmonic mixing).

**User value:** Practice Mode currently feels skeletal (425 lines, panel exists). This is the version that earns its place in the sidebar.

**Business value:** differentiator vs Lexicon. "Cadence helps you train" story.

**Cost:** ~2 weeks.

**Risk:** medium-high. Audio routing; deck state machine.

**Timing:** **1.1.**

---

### 12. iCloud + cloud destination unification (R-4 cloud canon, Option B)

**What:** Formalize dual-destination backups (iCloud Drive + Cadence-hosted), with explicit user choice per backup. Restore from either. Encrypted at rest. Key escrow optional.

**User value:** real cloud backup as a Pro feature.

**Business value:** subscription lever. Recurring revenue. Buy-out narrative.

**Cost:** ~6 weeks.

**Risk:** high. Encryption, key handling, restore UX, billing tie-in.

**Timing:** **1.1.** Today's recommendation: ship 0.9.7 with iCloud-only (Option A); revisit cloud at 1.1.

---

### 13. AI metadata enrichment (next-tier suggestions)

**What:** Beyond MusicBrainz lookups: suggest BPM/key/genre corrections based on local audio analysis confidence + community signal. Optional; opt-in.

**User value:** genuinely-better metadata than the providers offer.

**Business value:** moat. Network-effect data.

**Cost:** ~4 weeks.

**Risk:** medium. Privacy posture; provider terms.

**Timing:** **1.1+.**

---

### 14. Harmonic-mix Set Builder

**What:** Set Builder panel currently exists (`PrepPanel.tsx`, 554 lines). Promote to a real harmonic-graph builder: draggable track tiles, key-compatibility heat map, BPM transition graph, set-list export.

**User value:** the workflow that actually drafts a set.

**Business value:** mid-funnel value prop ("Cadence helps you build the gig, not just clean the library").

**Cost:** ~3 weeks.

**Risk:** medium.

**Timing:** **1.1.**

---

### 15. Community / Set sharing

**What:** Already a panel (511 lines). Today is a stub. Ship: profile, recent sets, follow DJs, comment, simple feed.

**User value:** organic stickiness.

**Business value:** community moat; recurring engagement.

**Cost:** ~6 weeks (with privacy/moderation work).

**Risk:** high. Trust / moderation / privacy.

**Timing:** **post-1.0**, gated.

---

## Tier 4 — Things NOT to add

| Idea | Reason to skip |
|---|---|
| **Audio output deck** | Massive scope for marginal gain. Cadence is a *library OS*, not a DJ controller. Lexicon overlap kills the moat. |
| **Live performance overlay** | Out of category. |
| **Plugin / extension system** | Premature optimization; concrete features have higher leverage. |
| **In-app tutorial videos** | Replace with great empty states + tooltips. |
| **Mobile companion app (now)** | Defer to 1.2; needs desktop product nailed first. |
| **Skinning / themes** | Sub-12px argument matters more; restraint > variety. |
| **Cloud streaming integration (Spotify play-in-app)** | Provider Terms; out of category. |
| **AI playlist generator** | Easy to build, hard to be useful. Avoid. |

---

## Recommended ordering for 0.9.7 → 1.0 → 1.1

**0.9.7 should-fix:** #1 (Diagnostics), #2 (Activity dot/toast), #4 (Backup empty state).

**1.0 (with R-1/R-2/R-3 splits + design pass):** #3 (Pre-Sync band), #5 (Quality undo), #6 (Cmd+Shift+F), #7 (Repair All — the headline feature), #8 (Waveform background), #9 (What changed), #10 (Coherence preview hover).

**1.1:** #11 (Practice Mode), #12 (Cloud canon Option B if approved), #14 (Set Builder upgrade).

**Post-1.0 (community, AI):** #13, #15.
