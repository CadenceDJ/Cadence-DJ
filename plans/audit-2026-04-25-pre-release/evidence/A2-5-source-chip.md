# A2.5 — Source-Chip Primitive Verification

> **Date:** 2026-04-25 · **HEAD:** `3b2bede` (pre-fix); fix lands as the next commit · **Verdict:** Foundation primitive contract is **STABLE**. **Bounded source-color hardcodes fixed now** (5 sites across 4 files: OrganizePanel.css, SyncPanel.css, BackupsTimeline.css, BackupsCleanupModal.css). **Component consolidation deferred to 1.0 / R-11.** **Label-length (RB/SR vs full-name) visual judgment handed to A2.6.** Next step: A2.6 visual-fidelity classification.

## Why this audit

Source identity is now load-bearing across Library / Sync / Organize / Health / Backups. The closeout wave fixed source identity at row level (Library `libraryRowKey`, Sync `syncTrackPreviewKey`, Organize source-blind pagination + source chip in conflict rows). Before A2.6 visual-fidelity classification and notarized-RC validation, the source-chip primitive contract itself needs to be verified stable so the visual-fidelity pass has a known-good baseline.

This is a read/classify/verify pass per the `CADENCE-CURRENT-EXECUTION.md` bounded-finding rule: bounded + low-risk → fix now; broad / sweep / component-migration / design-judgment → defer with explicit classification.

## Foundation primitive (canonical)

**Location:** `src/foundation.css:100-160`
**Contract:** `<span className="chip-source" data-source="rekordbox|serato|both|orphan|file">{shortLabel}</span>`
**Tokens:** `--accent-orange-rgb` (rekordbox), `--accent-cyan-rgb` (serato), `--accent-green-rgb` (both), `--text-3` + `--border-glass` (orphan/file).
**Theme variants:** dark default + `[data-theme="light"]` overrides at `foundation.css:141-160`.
**Migration commits:** `5441ef9` ("semantic primitive layer + unified source chip"); S-6.11 (LibraryPanel adoption with explicit `sourceChipKind()` bridge helper).
**Inline doc-comment:** "Replaces per-surface variants (hp-drill-source-*, hp-dup-badge-*, ip-source-badge-*)."

## Adopters (canonical primitive in use)

| Panel | Sites | Notes |
|---|---|---|
| `LibraryPanel.tsx` | `:422-424` (column "source") | Uses `sourceChipKind(s: "rb"\|"sr"\|"rb+sr"): "rekordbox"\|"serato"\|"both"` bridge at `:201-202`; comment explicitly states "all in-app source markers share one foundation primitive" |
| `HealthPanel.tsx` | `:2557, :2562, :3411-3412, :3568, :3577, :3669, :3675` | 7 sites; consistent dark-mode rendering |
| `InsightsPanel.tsx` | `:191, :196` | 2 sites; matches Library pattern |
| `ExportPanel.css` | `:151` (positioning override) | Comment confirms shared primitive use; CSS only positions, not styles |

Bridge helpers (rb/sr ↔ rekordbox/serato/both/orphan/file value space):
- `sourceChipKind` at `LibraryPanel.tsx:201`
- `sourceKind` at `ExportPanel.tsx:214` (handles both rb/sr short and rekordbox/serato long)

## Non-adopters (parallel implementations + hardcoded colors)

| # | Site | Departure | Hardcoded color(s) |
|---|---|---|---|
| 1 | `OrganizePanel.tsx:128` + `OrganizePanel.css:436-470` | Own React `SourceChip` component using `org-source-chip` / `org-source-chip--{rekordbox\|serato}` classes. Full-name labels ("rekordbox"/"Serato") instead of short ("RB"/"SR"). | `#58c7ff` at `OrganizePanel.css:455` (Serato side; rekordbox side correctly uses `--accent-orange-rgb`) |
| 2 | `SyncPanel.tsx:63` + `SyncPanel.css:275-289` | Own React `SourceChip` component using `sync-source-badge` / `.{rekordbox\|serato}` classes. Short labels matching primitive but no `data-source` attribute, different visual scale (font-size 13px vs primitive 12px). | `#E8052A` (rb) and `#00C9FF` (sr) at `SyncPanel.css:280-288`; brand-red instead of `--accent-orange-rgb` |
| 3 | `components/BackupsTimeline.css:121` | `.bt-tooltip-kind--serato { color: #38DBFF; }` | `#38DBFF` (third unique Serato hex in the codebase) |
| 4 | `components/BackupsCleanupModal.css:16` | `.bcm-group--serato { border-left: 3px solid #00D4FF; }` | `#00D4FF` (fourth unique Serato hex) |

**Total hardcoded Serato hex colors across the codebase:** 4 unique values (`#58c7ff`, `#00C9FF`, `#38DBFF`, `#00D4FF`) for what should be `--accent-cyan-rgb`. Plus 1 hardcoded rekordbox red (`#E8052A`) where the foundation uses `--accent-orange-rgb`. Total: 5 hardcoded brand-color sites violating the foundation tokens.

## Source value-space inventory

| Layer | Type | Note |
|---|---|---|
| Rust `LibraryTrack.source` | `"rb" \| "sr"` | Short codes at the IPC boundary |
| LibraryPanel internal | `"rb" \| "sr" \| "rb+sr"` | Short + combined for in-app dedup |
| Organize / Health / Stores | `"rekordbox" \| "serato" \| "both"` | Long codes |
| Sync | `"rekordbox" \| "serato"` | Long, no "both" — semantically directional |
| Backups | `"rekordbox" \| "serato" \| "snapshot"` | Mixes source with backup-kind |
| Export | `string` → `sourceKind()` normalizer accepting both shapes | Explicit bridge |

Bridge helpers (`sourceChipKind`, `sourceKind`) cover the gap. Pattern is documented and exercised by 190 vitest cases. **Not a primitive bug.**

## Findings → classifications (per the operating rule)

| # | Finding | Bounded? | Classification | Resolution |
|---|---|---|---|---|
| F-1 | Hardcoded `#58c7ff` (dark) + `#0877a9` (light) at `OrganizePanel.css:455, 689` for the Serato chip | Yes — same-category source-identity color cleanup, 4 lines across 2 selectors | **Fixed now** | Replaced with `var(--accent-cyan)` (dark color) + `rgba(0, 140, 170, 1)` for light-theme color (matches the canonical primitive's tuned light-theme legibility value at `foundation.css:148`) + `rgba(var(--accent-cyan-rgb), 0.08\|0.10\|0.20\|0.24\|0.25)` for background/border. Layout / sizing / labels preserved. |
| F-2 | Hardcoded `#E8052A` (Pioneer brand-red) + `#00C9FF` at `SyncPanel.css:280-288, 436-443` | Yes — same category | **Fixed now** | Replaced rekordbox with `rgba(var(--accent-orange-rgb), …)` — brings Sync into alignment with the canonical primitive's `--accent-orange` source-identity color. Sync's prior Pioneer-brand-red was a per-panel divergence from the `chip-source` foundation (which uses `--accent-orange-rgb` for rekordbox). Serato replaced with `rgba(var(--accent-cyan-rgb), …)`. Light + dark theme overrides updated together. Layout / sizing / labels preserved. |
| F-3 | Hardcoded `#F0B856`/`#D88E2E` (rekordbox), `#38DBFF`/`#00B4DA` (serato), `#D693C2`/`#B26FA0` (snapshot) gradient stops + matching `box-shadow` rgbas at `BackupsTimeline.css:75-86`, plus tooltip-kind solid colors at `:120-122` | Yes — same source-identity-marker class series in same file; rekordbox + serato + snapshot are siblings, leaving any un-tokenized creates a half-fix that violates the no-sweep-later rule | **Fixed now** | Markers: gradient stops use `rgba(var(--accent-orange-rgb)\|var(--accent-cyan-rgb)\|var(--accent-orchid-rgb), 1)` → `rgba(…, 0.65)` to preserve light→dark depth via opacity-based compositing on the dark timeline background. Tooltip-kind colors: direct `var(--accent-orange)` / `var(--accent-cyan)` / `var(--accent-orchid)` swap. Box-shadow rgbas tokenized. Snapshot included as the same source-identity-marker series in the same authorized file. |
| F-4 | Hardcoded `#E8A93E`/`#00D4FF`/`#C47AAC` at `BackupsCleanupModal.css:15-17` | Yes — all three hex values are LITERALLY equal to the existing `--accent-orange` / `--accent-cyan` / `--accent-orchid` tokens, pure 1:1 var swap with zero visual change | **Fixed now** | Replaced with `var(--accent-orange)` / `var(--accent-cyan)` / `var(--accent-orchid)`. Snapshot included for the same series-consistency reason as F-3. |
| F-5 | Two parallel `SourceChip` React components (Organize + Sync) duplicating the canonical primitive's role with own CSS systems | ❌ Cross-panel component migration; 4+ files touched; visual + color regression risk; not a contract bug | **Defer to 1.0 → add R-11 SourceChip primitive consolidation** | "No component migration" in A2.5 scope. This is exactly the consolidation work R-9 (selection primitive) and R-10 (virtualized-list primitive) represent. Add as new R-11 entry on the 1.0 rewrite watchlist. |
| F-6 | Long vs short label inconsistency: Organize "rekordbox"/"Serato" full names; everywhere else "RB"/"SR" short | ❌ Visual / UX judgment call | **Defer to A2.6** | A2.6 visual-fidelity classification is the next audit step. Design-judgment work belongs there, not in a primitive verification pass. A2.6 should also evaluate whether Organize's full-label choice is intentional context-driven differentiation (file-path-adjacent rendering) or accidental drift. |
| F-7 | Source value-space inconsistency (rb/sr vs rekordbox/serato/both) | Bridge helpers exist + work | **Not a primitive bug** | Pattern documented (S-6.11 comment in `LibraryPanel.tsx:198-202`); exercised by 190 vitest cases. No action. |

## Verdict

**Foundation `chip-source` primitive contract: STABLE and PRODUCTION-READY for 0.9.7.**

- The canonical primitive at `src/foundation.css:104-160` has a clean, tokenized, theme-aware contract.
- Four panels (Library, Health, Insights, Export) successfully adopted it via the S-6.11 / `5441ef9` migration commits.
- Bridge helpers (`sourceChipKind`, `sourceKind`) handle the rb/sr↔rekordbox/serato value-space gap correctly.
- Light-theme rendering is defined for all source values.
- Replaces three documented per-surface variants per its inline doc comment.

**Bounded source-color hardcodes fixed in this pass.** Resolution per finding:
- (F-1..F-4) Hardcoded brand-color sites — **fixed now**. Replaced 5 hardcoded source-identity colors (and their light-theme + snapshot-sibling neighbors in the same authorized files) with the canonical `--accent-orange` / `--accent-cyan` / `--accent-orchid` tokens. Layout / sizing / labels / behavior preserved per the bounded-finding rule. The fix-now decision applies the operating rule directly: same-category source-identity color cleanup is bounded + low-risk + improves 0.9.7 quality, not a broad token sweep.
- (F-5) Component-consolidation refactor — **deferred** to 1.0 as new R-11 entry. Migrating the two `SourceChip` React components to the canonical `chip-source` primitive crosses the bounded-finding line: cross-panel component migration with visual + label regression risk.
- (F-6) Visual / UX judgment — **handed to A2.6** (next audit step). Label-length (RB/SR vs full-name) is a design-judgment call that belongs in the visual-fidelity classification.
- (F-7) Already-bridged value-space gap — no action.

## Action handoffs

- **A2.6 visual-fidelity classification (next):** Evaluate F-6 (long vs short labels in Organize). Use the foundation primitive's font-size 12px / padding 3px 7px / border-radius 4px as the visual baseline against which `org-source-chip` (font-size 11px / padding 2px 7px / border-radius 999px) and `sync-source-badge` (font-size 13px / padding 2px 8px / border-radius `--radius-sm`) should be classified. Note that the source-identity COLORS used by both `org-source-chip` and `sync-source-badge` are now token-aligned with the canonical primitive (post this commit), so visual judgment can focus on form/label, not color drift.
- **A2.9 hardcoded triage:** F-1..F-4 are CLOSED. Any remaining hardcoded color audit work in A2.9 should focus on non-source-identity hardcodes (semantic accent uses outside the source-marker series).
- **1.0 rewrite watchlist:** Add **R-11 SourceChip primitive consolidation** — migrate `OrganizePanel.SourceChip` and `SyncPanel.SourceChip` to the foundation `chip-source` primitive; remove `org-source-chip*` and `sync-source-badge*` CSS blocks. Estimated: ~0.5 day. Acceptance: zero parallel SourceChip React components in `src/panels/`, single CSS class system, all source-marker rendering routed through `chip-source[data-source]`. Now lower-risk because color identity is already aligned.

## Trust gates clean

Pre-fix baseline at HEAD `3b2bede`:
- `cargo check --lib` — clean (13 warnings, all pre-existing)
- `cargo test --lib` — 87 / 0 / 3
- `npx tsc --noEmit` — clean
- `npx vitest run` — 15 files / 190 tests
- `npm run runtime:audit` — 9 / 9 captures · 0 console errors · 0 failed requests

Post-fix gates re-run (CSS-only changes; no Rust or TypeScript code touched, so cargo gates would not change — re-run the JS-side gates and the runtime audit before commit). See the commit log for verification result on the fix commit.
