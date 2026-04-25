# What Nadim Will Complain About

Predictive list. Each item has the form **complaint → root evidence → why it's predicted → fix**.

These are tied to specific repo lines so when Nadim raises them, the fix lane is already open.

---

## 1. "It still feels like a polished web app, not a native Mac DJ tool."

**Evidence:**
- Mixed icon system in sidebar — unicode glyphs (`◷ ♫ ⚡ ⊞`) for nav (`AppShell.tsx:97-115`), inline SVG for some admin items, custom symbols for others.
- 42 hardcoded hex colors in `AppShell.tsx`; tokens defined but bypassed.
- `runtime-library-mocked.png` (Codex) shows table density and chrome that read as "SaaS dashboard."

**Why predicted:** This is the highest-stakes perception gap and Nadim has flagged it explicitly in `CADENCE-OPERATING-STANDARD.md` ("calm, obvious, restrained, premium, fluid, coherent"). The product north star is Apple-native, the surface is web-native.

**Fix lane:** 1.0 design pass. Single icon system (SVG sprite or component lib). Migrate nav array hex literals to CSS vars (`--accent-orange`, `--accent-rose`, etc., already defined). Tighten table density to native-list scale. Audit chrome paddings/dividers for Apple-list parity (Lexicon is the comparator).

---

## 2. "Onboarding feels generic. There's no DJ moment."

**Evidence:**
- 9-step onboarding (`Onboarding.tsx:65`); Steps 4–5 (track density, key-format) read as "template SaaS onboarding."
- Step 8 ("Ready") is a generic checkmark hero, no DJ identity.
- No first-name welcome thread.
- Background orbs at opacity 0.15-0.18 are nearly invisible on bright displays.
- "Signing in unlocks cloud backup..." (line 932) — stale post-C-13.

**Why predicted:** Nadim's premium-first-impression bar is high; nothing in the current Onboarding earns the "this is mine" moment.

**Fix lane:** 1.0 design + product. Replace generic steps with DJ workflow priming (default sort, deck side, signature genre). Personalize with `{firstName}` from account. Subtle waveform-derived background. Drop the stale cloud copy now (0.9.7 should-fix).

---

## 3. "The Health Score label is sub-9px. I can't read it."

**Evidence:**
- `HealthPanel.tsx:128` — `fontSize: 9` on Score label.
- `HealthPanel.tsx:95` — `fontSize: 10` on a secondary label.
- 63 sub-12px font sizes in `src/`.

**Why predicted:** Nadim has explicit guidance in `CADENCE-OPERATING-STANDARD.md`: "sub-12px misuse... is a release-quality concern, not 'polish later.'" The Score label is on the highest-trust surface (Library Health is the headline panel).

**Fix lane:** 0.9.7 should-fix on the two HealthPanel instances. Audit the 63 sub-12px sites and reclassify each.

---

## 4. "The cloud copy is still in onboarding and account."

**Evidence:**
- `Onboarding.tsx:932`: "Signing in unlocks cloud backup, richer metadata, and more."
- `AccountPanel.tsx:949`: `<li>Cloud backups, devices, and sessions</li>`.
- C-13 closed the desktop Cloud surface but left these copy lines intact.

**Why predicted:** This will land hard the first time Nadim opens onboarding for a screenshot or deletes-account flow for a demo.

**Fix lane:** 0.9.7 should-fix. Two 1-line edits.

---

## 5. "I created a backup and it said success, but nothing was saved."

**Evidence:**
- `lib.rs:3596-3636` returns count even when 0 (no rekordbox or Serato library detected).
- `BackupsPanel.tsx:267-272` always `markCompleted` regardless of count.

**Why predicted:** First-time users without a connected library will hit this. The fix is small; the trust loss if it ships is large.

**Fix lane:** 0.9.7 should-fix. Treat `count === 0` as needs-review with empty-state copy.

---

## 6. "Activity has a needs-review task and I had no idea."

**Evidence:**
- `useTaskCenter.ts:51` — tasks persist 7 days but the only visibility is the topbar badge (`AppShell.tsx:1879-1881`).
- Badge counts running + needs_review together; once Activity drawer is collapsed and user navigates away, review work goes silent.

**Why predicted:** Real DJ workflow has many parallel tasks; review work piles up and gets forgotten.

**Fix lane:** 0.9.7 should-fix. Sidebar nav-item dot + small toast on `markNeedsReview`.

---

## 7. "Why does Cadence have an R2 endpoint if I don't use cloud?"

**Evidence:**
- `lib.rs:3660` `upload_file_to_url` registered (`generate_handler!` line 6253).
- Host-whitelist still includes `r2.cloudflarestorage.com` (`lib.rs:3671`).

**Why predicted:** This is the kind of detail that comes up in investor diligence or when Nadim re-reads the manifest before a release. Code-shape doesn't match product-story post-C-13.

**Fix lane:** 0.9.7 should-fix. Remove R2 host from whitelist; gate or remove `upload_file_to_url` based on cloud-canon final decision.

---

## 8. "I can't tell which library these Organize rows are from."

**Evidence:**
- Both-mode `OrganizePanel.tsx` rows: source identity in code (`organizeRowId`) but no SourceChip in the row template.
- Codex screenshot evidence (`runtime-mocked-observations.json`).

**Why predicted:** "Both mode" is the most natural use case for a multi-library DJ; sourceless rows fail the trust contract.

**Fix lane:** 0.9.7 should-fix. Add SourceChip to row template (the chip exists, just not consumed in this row layout).

---

## 9. "Why does Backups have a real confirm dialog and Account has a tiny inline button?"

**Evidence:**
- `BackupsCleanupModal.tsx:69` uses `DangerConfirmModal`.
- `AccountPanel.tsx` deactivation/unlink uses inline two-button confirm.
- `BackupsPanel.tsx:363-367` row-delete uses inline two-button confirm.

**Why predicted:** Inconsistency in destructive actions is a polish failure that's visible side-by-side.

**Fix lane:** 0.9.7 should-fix (BackupsPanel row-delete) + 1.0 should-fix (AccountPanel migration).

---

## 10. "I can't share what went wrong as a beta tester."

**Evidence:**
- No `Export Diagnostics` flow.
- Beta users have to copy console errors manually or screenshot.

**Why predicted:** Nadim has personally been testing on real libraries; this is the friction he hits every time something fails. Adding it makes the beta loop *vastly* more productive.

**Fix lane:** 0.9.7 should-fix. New `Settings → Export Diagnostics` writes redacted JSON.

---

## 11. "Sync trust state at the topbar isn't doing enough."

**Evidence:**
- LibraryCoherenceChip in topbar shows "Never synced" or last-sync timestamp.
- It clicks to Sync view but doesn't preview *what would happen if I sync now*.

**Why predicted:** A pre-gig DJ doesn't want to commit a sync without knowing the diff size. The chip is informational, not interactive enough.

**Fix lane:** 1.0 should-fix. Hover state shows quick diff: "12 tracks to push to Serato · 3 to pull to rekordbox."

---

## 12. "Background orbs are barely visible on my display."

**Evidence:**
- `Onboarding.tsx:278-283`: opacity 0.15-0.18 on dark, 0.35 on light. CSS radial-gradient with 80px blur. Mouse parallax.

**Why predicted:** On a bright Studio Display the orbs disappear. The visual fidelity argument is on this surface.

**Fix lane:** 1.0 should-fix. Bump opacity floor; introduce a more DJ-native motion (waveform-derived) or richer gradient.

---

## 13. "Insights / Community / Practice / Stores all feel the same."

**Evidence:**
- All five secondary panels share the same chrome (sidebar nav + topbar + table or grid).
- `InsightsPanel`, `CommunityPanel.tsx` (511), `PracticePanel.tsx` (425), `StoresPanel.tsx` (1,288), `PrepPanel.tsx` (554).

**Why predicted:** The operating standard says "Different screens should feel meaningfully different." Right now they're variations on a theme.

**Fix lane:** 1.0 product-design pass.

---

## 14. "The build is 889 KB JS + 419 KB CSS in one chunk."

**Evidence:**
- `npm run build` output. Wav assets 1.58 MB + 1.84 MB.

**Why predicted:** Nadim has perf instincts; this will surface when cold-start measurement happens on a 40k-track library.

**Fix lane:** 1.0 perf project. Code-split panels; lazy-load wav.

---

## 15. "Three audit folders sit side-by-side. Which one is real?"

**Evidence:**
- `plans/audit-2026-04-21-beta-readiness/`, `plans/audit-2026-04-25-pre-release/`, `plans/audit-2026-04-25-full-a-z/`, plus this one.
- `CADENCE-CURRENT-EXECUTION.md` is the canonical entry, but isn't visible from a `ls plans/`.

**Why predicted:** Cognitive load for any future agent or for Nadim re-orienting. The cleanup-and-stale-files map (`06-...`) addresses this.

**Fix lane:** 0.9.7 should-fix. Mark stale folders, add a one-page index at `plans/README.md` pointing to canon.
