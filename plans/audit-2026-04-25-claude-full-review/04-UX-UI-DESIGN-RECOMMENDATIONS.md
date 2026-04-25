# UX / UI / Design Recommendations

Premium-polish recommendations grouped by surface. Each: **the move · why · cost · timing**. No fluff.

This is a design-direction document, not a per-pixel spec. The execution belongs to a focused 1.0 design pass with actual mocks.

---

## A. Cross-app standards (the bar)

1. **Single icon language.** Pick one of: SF Symbols (where viable in Tauri), a curated SVG sprite, or a single icon component lib. Eliminate unicode glyphs from nav (`AppShell.tsx:97-115`). Cost: ~1 day to inventory + restyle. Timing: 1.0 blocker.
2. **Token enforcement.** Add a CI check that fails on inline hex literals in `src/` (allow exceptions in `theme/` files). 759 hex sites today; goal is <50 by 1.0. Cost: ~0.25 day for the lint rule + ~3 days for the migration. Timing: 1.0 blocker.
3. **Minimum text size.** No body text under 12px. Score/metric labels: 12px minimum at 1× DPI. Audit `HealthPanel.tsx:128` (9px), `:95` (10px) and the 63 sub-12px sites. Cost: 1 day. Timing: 0.9.7 should-fix for the two HealthPanel instances.
4. **Destructive-action consistency.** Every destructive action uses `DangerConfirmModal`. Today there's 1 caller via `BackupsCleanupModal.tsx:69`. Migrate AccountPanel deactivation/unlink and BackupsPanel row-delete. Cost: ~0.5 day. Timing: 0.9.7 should-fix (BackupsPanel) + 1.0 should-fix (AccountPanel).
5. **Activity surfaces every state change.** Long-running actions: `addTask`. `markNeedsReview` triggers a sidebar nav-item dot AND a one-time toast. Cost: ~0.5 day. Timing: 0.9.7 should-fix.

---

## B. App Shell

1. **Collapse status signals into a single bottom dock or right-side panel.** Today the topbar carries: search · Insights · Cmd+K · Health tray · LibraryCoherenceChip · Activity badge · NotificationBell. That's 7 affordances jammed into one row at varying semantic levels. Group "command" (search, Cmd+K) on one side, "status" (Activity + Coherence + Health tray + NotificationBell) on the other with a visual divider. Cost: ~1 day. Timing: 1.0 blocker.
2. **Sidebar group spacing.** Current groups (Health · Library · Perform · Admin) read flat. Increase between-group spacing; reduce inside-group spacing; promote group labels from gray-3 to gray-2. Cost: ~0.25 day. Timing: 1.0 should-fix.
3. **LibraryCoherenceChip becomes interactive.** Hover/click state shows "12 tracks to push, 3 to pull" diff preview without committing the user to a Sync view jump. Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## C. Onboarding / First Launch

1. **DJ-native steps replace generic ones.** Step 4 (track density) and Step 5 (key format) → replace with: deck-side preference, default sort, signature genre. Cost: ~1 day. Timing: 1.0 should-fix.
2. **First-name welcome thread.** When account email is known, surface `Welcome, {firstName}` at Step 1 and Step 8. Cost: <0.25 day. Timing: 1.0 should-fix.
3. **Drop "cloud backup" copy.** `Onboarding.tsx:932` → "Signing in unlocks richer metadata, sync, and more." Cost: trivial. Timing: 0.9.7 should-fix.
4. **Background orbs: lift opacity floor + add motion that earns.** Bump base opacity to ~0.28 dark / ~0.45 light. Replace mouse parallax with a subtle waveform-derived background (sourced from a generic sample on first launch, or from the user's "All Tracks" first-loaded waveform thereafter). Cost: ~1 day. Timing: 1.0 should-fix.
5. **Step 8 hero replaces checkmark.** Replace generic check + "You're all set" with an actual library snapshot card: "Your library is ready · 19,385 tracks · 450 playlists · last synced 2m ago." Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## D. Library Panel

1. **Native-list density.** Reduce row height ~10%; tighten horizontal cell padding; lighten dividers to ~6% opacity. Compare to Apple Music and Lexicon. Cost: ~0.5 day. Timing: 1.0 should-fix.
2. **Source chips: one canonical size + style across Library, Sync, Organize, Health.** Today they're inconsistent. Cost: ~0.25 day. Timing: 1.0 should-fix.
3. **Selection chrome.** Selected row treatment is currently a tinted background; promote to a leading 2px indigo bar + tinted background, matching native macOS list selection. Cost: ~0.25 day. Timing: 1.0 should-fix.

---

## E. Health Panel

1. **Premote score legibility.** `HealthPanel.tsx:128` `fontSize: 9` → 12px or 13px with weight 600. `:95` 10px → 12px. Cost: trivial. Timing: 0.9.7 should-fix.
2. **Single restore primitive.** `HealthPanel.tsx:2699-2721` has triplicated Serato/Rekordbox/Trash restore branching. Extract a `RestoreFlow` component owning all three; one banner, one CTA, three under-the-hood paths. Cost: ~1 day. Timing: 1.0 should-fix (R-7 unification adjacent).
3. **Quality Coach undo.** Mirror Duplicates `lastApply` pattern in Replace flow. Cost: ~0.5 day. Timing: 1.0 should-fix.
4. **Auto-clean mode copy.** `HealthPanel.tsx:2650` → explain what differs between Conservative and Aggressive in the toggle copy ("Conservative: keep oldest in playlists" / "Aggressive: keep highest-quality only"). Cost: trivial. Timing: 1.0 should-fix.

---

## F. Sync

1. **Pre-sync trust band on Sync Pick.** Mirror Export's pre-export trust band: drive (here, target library) name, track count, conflict count, "Backup created automatically before write." Cost: ~0.5 day. Timing: 1.0 should-fix.
2. **Done-state diff snapshot.** Show the actual change: "+12 to Serato · +3 to rekordbox · 2 needs-review" rather than generic "Sync complete." Cost: ~0.25 day. Timing: 1.0 should-fix.
3. **Restore-from-backup link on Sync Done partial-fail.** "If something looks wrong, restore from the snapshot taken 30s ago." Cost: trivial. Timing: 1.0 should-fix.

---

## G. Organize

1. **SourceChip in Both-mode rows.** Add to row template; the chip primitive exists. Cost: ~0.25 day. Timing: 0.9.7 should-fix.
2. **Conflict row height.** Current 52px fixed virtual rows clip long conflict copy. Either expand to 64-72px for conflict rows specifically, or wrap with two-line conflict description. Cost: ~0.5 day. Timing: 0.9.7 should-fix.
3. **Apply hero with terminal proof.** After apply, hero card shows: moved · skipped · conflicts resolved · errors. Mirrors Export's pattern. Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## H. Backups

1. **Empty-state copy when zero supported libraries.** `lib.rs:3596-3636` returns count 0 → frontend shows "No rekordbox or Serato library found to back up. Connect one in Settings." Cost: trivial. Timing: 0.9.7 should-fix.
2. **Row-delete migrates to DangerConfirmModal.** Cost: ~0.25 day. Timing: 0.9.7 should-fix.
3. **Backup timeline visualization.** Group backups by week with sparkline showing snapshot frequency. Cost: ~1 day. Timing: 1.0 should-fix.

---

## I. Account / Auth

1. **Drop "Cloud backups" from delete-scope list.** `AccountPanel.tsx:949` → "Linked devices and sessions." Cost: trivial. Timing: 0.9.7 should-fix.
2. **Promote "Manage billing" CTA from ghost to primary.** Currently `.ap-btn--ghost` (line 603); for a paying user this is a subtle revenue surface that should not be a ghost button. Cost: trivial. Timing: 1.0 should-fix.
3. **Provider-link icons + status row.** Show "Connected · last sign-in 3d ago" beneath each provider. Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## J. Export

This is the gold-standard surface in the audit. **Don't touch the structure.** Optional: add an explicit pre-flight ack checkbox ("I'll test this USB before live use") so the user has a moment of discipline. Cost: trivial. Timing: 1.0 should-fix.

---

## K. Insights / Community / Practice / Stores / Settings

These five panels share the same chrome and feel similar to each other. Each needs **one signature element** that makes it feel unmistakably itself:

- **Insights:** a hero data-viz the user sees first (e.g., "Genre evolution over 12 months" curve).
- **Community:** profile avatars + activity feed; not a table.
- **Practice:** a deck-mockup background watermark with key/BPM display.
- **Stores:** album-art tile grid as the primary view, not a table.
- **Settings:** sectioned card stack with native-feel toggles.

Cost: ~3 days for all five. Timing: 1.0 product-design pass.

---

## L. Visual fidelity & motion

1. **Background orbs:** see C.4 above.
2. **Splash / launch:** today's splash is fine but generic. Add a 600ms deck-spin or waveform-pulse animation that maps to the brand-colors gradient. Cost: ~1 day. Timing: 1.0 should-fix.
3. **Panel transitions:** Current panel switching is instant. Add a 180ms cross-fade with translateY(2px) — calm, premium. Cost: ~0.5 day. Timing: 1.0 should-fix.
4. **Hero state transitions:** Hero panels (Sync Done, Health Overview clean, Quality Coach finale, Export Done) deserve a moment. Today they fade in flatly. Add an emerge-from-blur with the result number animating from 0 → final value. Cost: ~1 day. Timing: 1.0 should-fix.

---

## M. Copy / verbiage discipline

1. **DJ-native vocabulary.** Audit user-facing strings for "tracks" vs "songs," "library" vs "collection," "transport" vs "playback," "key" vs "tone." Current is mostly correct but inconsistent. Build a glossary doc. Cost: ~0.5 day. Timing: 1.0 should-fix.
2. **Microcopy under risk.** Every destructive button/modal explicitly names what's at risk: "Delete 4 backups (~3.2 GB)" vs "Delete." Most flows already do this; audit for the holdouts. Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## N. Diagnostics surfaces

1. **Settings → Export Diagnostics.** New small component, writes redacted JSON. Cost: ~1 day. Timing: 0.9.7 should-fix.
2. **In-app feedback shortcut.** Cmd+Shift+F opens a quick feedback popover with "Bug · Idea · Feedback" radio + the 2KB serialized form (already in `FeedbackPanel.tsx`). Cost: ~0.5 day. Timing: 1.0 should-fix.

---

## What NOT to polish before the structural work

- Don't iterate on inline `style={{...}}` colors in `HealthPanel.tsx` until R-1 split lands; you'll churn the diffs.
- Don't refactor the sidebar nav items list until the icon system decision is made.
- Don't touch `lib.rs` Utilities cluster until R-3 starts; otherwise merge conflicts compound.
- Don't add new CSS variables before the existing 50+ are fully consumed (counterproductive).
