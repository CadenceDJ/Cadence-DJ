# Roadmap to 1.0

**1.0 = full release.** Phases D → I.

After 0.9.7 ships (last beta), the bar for 1.0 is bounded structural work + a real design pass + perf + E2E + final audit. No new features required — the tier-1 features in `08-FEATURE-UPGRADES-AND-ADDITIONS.md` are the ones that *headline* 1.0; everything else is post-1.0.

**Realistic calendar:** 6-9 working weeks from 0.9.7 ship.

---

## Phase D — Bounded structural rewrites (R-1 → R-3 + R-7 + R-8)

**Why first:** every Phase E/F/G change is easier on a split codebase. Patches stack better; design diffs are local; perf wins are isolable.

| Lane | Sprint | Output |
|---|---|---|
| **D-1 R-1 HealthPanel split** | 3-4 weeks | 6 sub-panel extracts: `health/QualityCoach`, `MissingTags`, `Duplicates`, `MissingFiles`, `SyncConflicts`, plus `health-next/LibraryHealth.tsx` promoted to canonical Overview. HealthPanel.tsx ~1,500 lines max. |
| **D-2 R-2 LibraryPanel split** | 2-3 weeks | 6 sub-component extracts: `library/LibraryTable`, `DeckController`, `LibrarySelection`, `PlaylistTree`, `BulkActionBar`, `LibraryStats`. LibraryPanel.tsx ~1,500 lines max. |
| **D-3 R-3 lib.rs Utilities cluster + auth + cloud (or remove) extracts** | 1 week | Auth → `core/auth_commands.rs`. Cloud → `core/cloud_commands.rs` if Option B; else removed. lib.rs ~3,500-4,000 lines. |
| **D-4 R-7 Health Overview canonicalization** | 0.5 week | Single source of truth for health summary; remove duplication. |
| **D-5 R-8 DangerConfirmModal full migration + token sweep** | 1 week | All destructive actions use the primitive. Hardcoded hex count <50; sub-12px sites all classified. |

**Phase D exit criteria:** 4 monoliths reduced; design system tokens consumed; no panel >1,500 lines outside the extract spec.

---

## Phase E — Premium polish + token sweep + native macOS craft

**Why second:** with monoliths split, design changes are local diffs and review velocity multiplies.

| Lane | Sprint | Output |
|---|---|---|
| **E-1 Icon system unification** | 0.5 week | Single SVG sprite or component lib. Nav array hex literals migrated to CSS vars. |
| **E-2 Density + chrome pass** | 1 week | Apple-list parity (Lexicon comparator). Row heights, dividers, padding scale audit. |
| **E-3 Onboarding rebuild** | 1 week | DJ-native steps. First-name welcome thread. Waveform-derived background. Step 8 hero replaces generic checkmark. |
| **E-4 AppShell topbar reorg** | 0.5 week | Status signals (Activity, Coherence, Health tray, NotificationBell) grouped; visual divider from command surfaces. |
| **E-5 Five-panel signature-element pass** (Insights, Community, Practice, Stores, Settings) | 1 week | Each panel earns its place visually. |
| **E-6 Hero state transitions + panel cross-fade** | 0.5 week | 180ms cross-fade with 2px translateY. Hero counters animate. |

**Phase E exit criteria:** native-feel parity demos cleanly side-by-side with Lexicon/Apple Music. Investor pitch deck screenshots are taken from this build.

---

## Phase F — Performance + cold-start

| Lane | Sprint | Output |
|---|---|---|
| **F-1 Panel code-splitting** | 0.5 week | `vite.config.ts` `manualChunks`. Per-panel chunks. Initial JS <300 kB. |
| **F-2 Lazy wav assets** | 0.25 week | First-use trigger. |
| **F-3 Cold-start measurement on 40k tracks** | 0.5 week | Baseline: TTI, memory, GPU. Bundled into release notes. |
| **F-4 Memory snapshot** | 0.25 week | Confirm no leaks on real `npm run desktop`; capture at 10/30/60 min. |
| **F-5 Virtualized-list primitive (R-10)** | 1 week | After R-1, R-2 ship — pattern is stable; extract `src/components/VirtualList.tsx`. |

**Phase F exit criteria:** TTI <1.5s on a 40k-track library; memory plateaus; no leak signal.

---

## Phase G — E2E harness + CI

| Lane | Sprint | Output |
|---|---|---|
| **G-1 Root Playwright config + fixtures** | 1 week | `playwright.config.ts` at repo root; `tests/fixtures/` with seeded RB + Serato libraries. |
| **G-2 Critical-flow E2E coverage** | 1 week | Onboarding · Library · Health · Backups · Sync · Organize · Export · Account flows. |
| **G-3 Tauri integration test** | 0.5 week | Deep-link receipt harness (S-8 8.7 escape valve for A1). |
| **G-4 GitHub Actions CI** | 0.5 week | tsc + vitest + cargo + Playwright on PR; macos-latest runner. |

**Phase G exit criteria:** PRs blocked on regressions; release-candidate validation reproducible without human gating.

---

## Phase H — Final audit

| Lane | Sprint | Output |
|---|---|---|
| **H-1 Full A-Z audit on the 1.0 candidate branch** | 1 week | Same protocol as this audit + Codex's. Verify Phase D-G outputs. |
| **H-2 Security / privacy review** | 0.5 week | Permissions audit. IPC contract review. Local data handling. Telemetry posture. |
| **H-3 Performance regression test** | 0.5 week | Compare F-3 baseline. |
| **H-4 Native macOS craft polish** | 1 week | Final gloss pass. Sub-pixel alignment, motion timing, copy proofread. |

**Phase H exit criteria:** investor / competitor / DJ all pass review with zero critical findings.

---

## Phase I — Release mechanics (1.0 ship)

| Lane | Sprint | Output |
|---|---|---|
| **I-1 Version bump to 1.0** | 0.25 day | All 5 sites: VERSION, package.json, src-tauri/Cargo.toml, src-tauri/tauri.conf.json, src/changelog.ts. |
| **I-2 Release notes** | 0.5 day | What's new (1.0 features), what's better (architecture), what's faster (perf), what's different from 0.9.7. |
| **I-3 Notarized binary cut** | 5+ days | Notary cycle. |
| **I-4 Distribution surfaces** | 0.5 day | Website pricing/download/changelog updated; email-beta-update template archived; relaunch comms drafted. |
| **I-5 Final A1/4.2 + 1.0 sanity** | 1 day | Notarized RC validation against 1.0 acceptance criteria. |

---

## Headline 1.0 features (from `08-FEATURE-UPGRADES-AND-ADDITIONS.md`)

These are feature work that lands during the design phase (E):

- **Library Health "Repair All"** guided one-click pass — the marquee 1.0 demo.
- **Pre-Sync trust band** matching Export's pattern.
- **Quality Coach undo** for symmetry with Duplicates.
- **Cmd+Shift+F quick-feedback popover** — beta loop velocity persists into 1.0.
- **Smart waveform-derived background** — premium first-impression.
- **Library "What changed" drawer** — major engagement surface.
- **Coherence preview hover** — small, polished.

---

## NOT in 1.0

- Practice Mode rebuild (defer to 1.1).
- Set Builder harmonic-graph (defer to 1.1).
- Cloud canon Option B (formalized dual destination + billing tie-in) — 1.1.
- Community / set sharing — post-1.0.
- AI metadata enrichment — 1.1+.
- Mobile companion — 1.2+.
- Plugin system — never (or later).

---

## Sequencing summary

| Weeks from 0.9.7 ship | Phase | Lane focus |
|---|---|---|
| 1-4 | D | Monolith splits + token sweep |
| 4-7 | E | Premium polish + onboarding + native macOS craft |
| 7-8 | F | Perf + cold-start |
| 8-9 | G | E2E + CI |
| 9 | H | Final audit |
| 9-10 | I | Release mechanics + notarized binary |

**Aggressive but feasible: 9-10 weeks → 1.0.**

---

## What 1.0 achieves

- Investor-ready demo: "one-click Repair All on a 40k-track library, native-feel UI, full library coherence chip preview, three-method auth confirmed."
- Competitor parity broken: trust + UX > Lexicon. Not feature-parity-chase.
- Codebase shape: four monoliths split. Hardcoded debt under threshold. E2E covers critical flows. Cold-start measured.
- Beta loop: diagnostics export bundled, telemetry posture clear, feedback contextual.
- Bench-ready for 1.1 cloud + Practice Mode rebuild.

**1.0 is shippable as a paid product.** 0.9.7 is the last beta on the way there.
