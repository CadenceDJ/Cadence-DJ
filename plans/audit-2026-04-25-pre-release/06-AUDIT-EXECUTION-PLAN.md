# 06 — Audit Execution Plan (forward path A2 → release)

Phase A0 + A1 complete (this artifact bundle). What follows.

---

## Phase A2 — Targeted runtime + verification audit (4-5 days)

**Purpose:** close every "needs A2 evidence" item from `05-REWRITE-WATCHLIST.md`, plus apply Phase 1A/1B-rigor code-trace to the 4 unaudited trust flows. Resolve every Tier-1 / Tier-2 finding to PASS, FIX, or BLOCK.

**Standards locked in `07-PREMIUM-STANDARDS-ADDENDUM.md`** — every A2 pass measures against the no-monolith rule, the hardcoded-as-structural-debt rule, the 7-question Activity truthfulness contract, and the verdict-discipline schema. The addendum is binding for every evidence file.

### A2.0 — Premium-standards addendum
- Already complete. See `07-PREMIUM-STANDARDS-ADDENDUM.md` (workspace root) and `evidence/A2-0-premium-standards-addendum.md` (audit reference).

### A2.6 augmentation — background-orb visual-fidelity sub-pass
- Locate orb rendering (file:line), render technique, retina behavior, premium-bar verdict, fix path. See addendum §5.2.

### A2.8 augmentation — launch/welcome feasibility data
- DJ name vs first name source paths; current first-launch state. Feasibility input for Phase B / Phase E. See addendum §5.1.

### A2.1 — Rust code-trace closure (1 day)
- **N-3:** trace `replace_audio_file` Rust contract — verify snapshot-or-abort. Output: `evidence/A2-1-replace-audio-file.md`.
- **N-4:** trace `create_manual_backup` Rust signature — confirm whether `ManualBackupResult` supports partial success. Output: `evidence/A2-1-create-backup.md`.
- **R-7 confirmation:** trace `remove_rekordbox_track_refs` + `remove_serato_track_refs` — verify they DON'T snapshot internally. Output: `evidence/A2-1-remove-track-refs.md`.

### A2.2 — Frontend `markCompleted`-guard sweep (0.5 day)
- **N-2:** read every `markCompleted` callsite (49 in HealthPanel + 21 in LibraryPanel + 11 in BackupsPanel + 7 + 6 + 3 + 3 + 3 + 3 + 2 = ~108 total). Classify each as guarded / unguarded. Output: `evidence/A2-2-markCompleted-guards.md` with file:line × verdict table.

### A2.3 — Phase 1A/1B-rigor audit on 4 unaudited flows (1.5 days)
- **N-6.1:** `StoresPanel.applyTagEdits` (publish) — terminal mapping, partial-fail, atomicity.
- **N-6.2:** `BatchEnrichUI` aggregate — partial-fail aggregation across providers.
- **N-6.3:** `LibraryPanel` Publish-to-Both aggregate task (`7421ca3`) — verify single-aggregate-task pattern still holds.
- **N-6.4:** AppShell auto-scan-on-launch (`b6d9641` Slice 1A) — what runs during cold-start; honest signaling?
- Output: `evidence/A2-3-flows.md` with per-flow tables matching Phase 1A/1B format.

### A2.4 — Source-chip primitive adoption verification (0.25 day)
- **N-1:** grep all `<span class*="chip"` / `<div class*="chip"` JSX; verify `data-source=` consumption rate.
- Output: `evidence/A2-4-chips.md`.

### A2.5 — Premium-bar design review on F-1/F-3/F-6/F-7 + Onboarding + AppShell (1.5 days)
- **N-9:** invoke `top-design`, `refactoring-ui`, `ux-heuristics`, `liquid-glass-design`, `web-typography` skills against each surface in screenshot form. Score: hierarchy, spacing, color discipline, motion, native cues, copy DJ-native, depth.
- Output: `evidence/A2-5-design-review.md` with per-surface 0-10 score + specific finding list.

### A2.6 — Cold-start performance trace on 40k library (0.5 day)
- **N-7:** seed a 40k library fixture; run via `npm run dev` against Tauri-mock harness; capture Chrome DevTools MCP performance trace; measure TTI; identify `Promise.allSettled` hand-off cost.
- Output: `evidence/A2-6-coldstart.md` with TTI per library size + flame-chart screenshot.

### A2.7 — Onboarding state-machine integrity audit (0.5 day)
- **N-8:** code-trace 9 steps; verify decline / quit / plan-mismatch / Stripe-lag / OAuth-fail recovery.
- Output: `evidence/A2-7-onboarding.md`.

### A2.8 — Inline-`style=` triage (0.25 day)
- **N-10:** classify 38 inline-style sites as dynamic (acceptable) or static (token violation).
- Output: `evidence/A2-8-inline-styles.md`.

### A2.9 — Light-theme decision input (0.25 day)
- **N-5:** measure `[data-theme="light"]` override duplications; render a representative panel in light theme; document gaps.
- Output: `evidence/A2-9-light-theme.md` (decision goes to Phase B).

### A2.10 — Click-path audit on top 5 critical flows (0.5 day)
- Use `click-path-audit` skill on Sync, Sync Conflicts safe, Organize, Backup-cleanup, Export — find any "individually-correct, cancel-each-other-out" bugs (the `#14` bug class).
- Output: `evidence/A2-10-click-paths.md`.

### A2.11 — Tauri integration-test harness for deep-link receipt (0.5 day if scoped now; defer if too large)
- Provide an alternative validation path for A1 + 4.2 that doesn't require notarized binary. Either ship a harness OR explicitly accept the dependency on signed binary and schedule the cut.
- Output: `evidence/A2-11-deep-link-harness.md`.

**Phase A2 → Phase B block conditions:**
- Any new finding upgrades a Tier-2/3 item to Tier-1 without resolution
- Any "needs A2 evidence" item that returns "evidence inconclusive — needs deeper Rust trace" goes back to A2 expansion, not skipped
- Any premium-bar review (A2.5) scores < 6/10 on a just-shipped surface — that surface goes back to design before 0.9.7

---

## Phase B — Decision freeze (1 day)

User-led, evidence-driven. Outputs:

1. **Cloud canon decision:** R-4 option (i)/(ii)/(iii) selected.
2. **Light-theme decision:** ship 1.0 / defer / remove `[data-theme="light"]`.
3. **0.9.7 scope confirmation:** which Tier-1 blockers ship in 0.9.7; which Tier-1 blockers explicitly defer with honest copy (e.g., R-6 with copy disclosure).
4. **Rewrite watchlist final lock:** the 10-item list from `05-` confirmed, expanded, or contracted with written justification. **No item removed without addressing the evidence cited.**
5. **A1 / 4.2 escape valve:** signed-binary cut today OR Tauri test harness commitment.
6. **Output:** `plans/audit-2026-04-25-pre-release/B-DECISION-FREEZE.md` with the 6 above pinned.

---

## Phase C — 0.9.7 last-beta close-out (3-5 days)

Patch-only sprint. Apply ONLY the 0.9.7-blocker patches from `05-`:

| # | Item | Effort |
|---|------|--------|
| C-1 | F-RF-1: Quality Coach Replace addTask wrap | 0.5 day |
| C-2 | F-RF-2: replace_audio_file backup-abort verification (and fix if needed) | 0.5 day |
| C-3 | F-RF-3..5: Duplicates Remove addTask + snapshot wrap (MVP — full atomic rewrite is R-7 in Phase D) | 1 day |
| C-4 | F-RF-6: Missing Files scan addTask | 0.25 day |
| C-5 | F-RF-7..8: Backups Cleanup addTask + per-item failure surfacing | 0.5 day |
| C-6 | F-RF-9: create_manual_backup partial-fail branch (if N-4 confirms gap) | 0.25 day |
| C-7 | F-RF-12: Organize "Both" partial cancel — short-circuit before SR | 0.25 day |
| C-8 | T2-3 (N-2): any unguarded `markCompleted` site fixed | scope-dependent |
| C-9 | P-2: Onboarding inline-style colors → tokens | 0.25 day |
| C-10 | R-4 (option chosen in B): cloud canon resolution code change | 0.5 - 2 days |
| C-11 | A1 + 4.2 validation per Phase B escape valve | depends |
| C-12 | Synchronized version bump 0.9.6 → 0.9.7 across 5 files + changelog | 0.5 day |
| C-13 | Universal build → notarize → staple → upload → GitHub Release v0.9.7 | 0.5 day |
| C-14 | Phase 1A/1B re-run on every patched flow + helper-test green | 0.5 day |

**Exit gate:** signed v0.9.7 binary downloaded, A1 intercept verified live, 4.2 three-method screenshots captured, 164+ tests green.

---

## Phase D — Structural rewrites (2-3 weeks)

Apply the rewrite watchlist (`05-`). Each rewrite as own branch, helper-test pinned, Phase 1A/1B-style audit re-run on its surface.

| # | Rewrite | Size | Order |
|---|---------|------|-------|
| D-1 | R-1 HealthPanel split (largest unblocker) | large (~7d) | 1 |
| D-2 | R-2 LibraryPanel split (parallelizable with D-1 if separate developer) | large (~7d) | 1-parallel |
| D-3 | R-3 lib.rs decomposition (parallelizable; per-domain) | large (~10d) | 1-parallel |
| D-4 | R-7 Duplicates Remove unification (depends on R-1 split land) | medium (~4d) | 2 |
| D-5 | R-6 Sync Conflicts batch atomicity (depends on R-3 sync_commands clarity) | medium (~5d) | 2 |
| D-6 | R-8 DangerConfirmModal full migration (depends on R-2 LibraryPanel split for clean callsites) | small-medium (~3d) | 2 |
| D-7 | R-9 Selection primitive consolidation (depends on R-2) | small-medium (~3d) | 2 |
| D-8 | R-10 Virtualized-list primitive (depends on R-1 + R-2) | small-medium (~3d) | 2 |
| D-9 | R-5 #14 root cause | medium (~5d) | 2 |
| D-10 | P-3, P-4: delete dead code (`health-next/`, JobQueuePopover, ScanProgressPill) | small | anytime |

**Exit gate:** every rewrite green-tested + Phase 1A/1B re-run + helper tests + audit evidence per rewrite. Cannot proceed to E without.

---

## Phase E — Premium-bar polish + token sweep (1 week)

Now that splits are done, the per-file token sweeps unblock:

- **E-1:** Brand-color hex sweep (P-1) — 23 sites → tokens.
- **E-2:** Typography token adoption — 975 hardcoded font-sizes → ~100. Per-file pass.
- **E-3:** Hex hardcode reduction — 851 → ~100.
- **E-4:** Sub-12px audit + sweep (62 sites → keep/bump per-site decision).
- **E-5:** F-1, F-3, F-6, F-7 design-review fixes (from A2.5 findings).
- **E-6:** Light-theme decision implementation.
- **E-7:** Inline-`style=` triage fixes (N-10).
- **E-8:** Onboarding inline-style sweep (post C-9 cleanup).
- **E-9:** ActivityRunningBanner coverage gap (P-8).
- **E-10:** Reveal-in-Finder error toast parity (1B.3.7).
- **E-11:** Export folder-structure preview real-track sample (1B.3.5).

**Exit gate:** measured drops — font-size <100, hex <100, sub-12px audited & each justified.

---

## Phase F — Performance + cold-start (3-5 days)

- **F-1:** Cold-start trace on each library size (empty / 50 / 5k / 40k).
- **F-2:** Bundle splitting — main route < 500 kB.
- **F-3:** Inline `.wav` extraction → streamable.
- **F-4:** `Promise.allSettled` cold-path → streamed/chunked hand-off.
- **F-5:** Bare-await hazard list closure (HealthPanel:1302, StoresPanel:332, AppShell:565).

**Exit gate:** TTI < 2s on 40k library; bundle main < 500 kB; perf-evidence artifact.

---

## Phase G — E2E + CI (3-5 days, parallelizable with E day-3+)

- **G-1:** Playwright config + 7 happy-path journeys (Onboarding, Sync clean, Sync conflicts safe, Organize, Backup-create-restore, Export, F-2 Apply N safe).
- **G-2:** GitHub Actions workflow (PR checks gating main).
- **G-3:** cargo-audit install + fail-on-CVE.
- **G-4:** ESLint + Prettier + husky pre-commit.
- **G-5:** Branch protection.

**Exit gate:** all 7 E2E journeys green in CI; PR check gate on main.

---

## Phase H — Final pre-release audit (2 days)

- Re-run Phase 1A + 1B contract verification.
- Re-run cross-surface coherence walks on every panel.
- Design-system overall score ≥ 8.
- ship-check + code-gate on every surface.
- Record the "0-defect screenshot tour."

**Exit gate:** zero blockers; all 7 E2E green; helper tests green; ship-check green.

---

## Phase I — Release mechanics (1 day)

- **I-1:** Synchronized version bump 0.9.x → 1.0.0 across 6 files.
- **I-2:** changelog 1.0 entry.
- **I-3:** Universal build → notarize → staple.
- **I-4:** Upload to Vercel Blob.
- **I-5:** GitHub Release v1.0.
- **I-6:** Site copy + pricing live.
- **I-7:** Fresh-Mac onboarding test.

---

## Estimated calendar (working days)

| Phase | Days | Cumulative |
|-------|------|-----------|
| A2 | 5 | 5 |
| B | 1 | 6 |
| C (0.9.7) | 4 | 10 |
| D | 14-21 | 24-31 |
| E | 7 | 31-38 |
| F | 4 | 35-42 |
| G (parallel from E day 3) | 3 | (no add) |
| H | 2 | 37-44 |
| I | 1 | 38-45 |

**Realistic 1.0 ship:** 6-9 weeks from 2026-04-25, i.e. 2026-06-08 to 2026-06-29.

This is the honest path. Faster requires shrinking the rewrite list, and the evidence in this audit doesn't support shrinking it.
