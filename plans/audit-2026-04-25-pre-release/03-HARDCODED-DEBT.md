# 03 — Hardcoded Debt Inventory (HEAD `0c0bd18`)

Measured fresh. Master-status numbers are stale (see 00-CURRENT-TRUTH).

## Headline counts

| Metric | Master-status | Measured at HEAD | Delta |
|--------|---------------|-------------------|-------|
| Hardcoded `font-size:` | 841 | **975** | +134 (+16%) |
| Hardcoded hex colors | 744 | **851** | +107 (+14%) |
| Sub-12px font sites | 40 | **62** | +22 (+55%) |

**All three measurements grew during the recent product-quality sprints.** Tokens for color (`--accent-orange/pink/orchid/purple/cyan/red/green`) and type (`--text-xs..--text-5xl`) are defined in `src/AppShell.css:22-100+` but adoption did not happen at the same pace as feature shipping.

## Top 15 worst files — hardcoded font-size count

| Count | File | Risk class |
|-------|------|-----------|
| 243 | `src/panels/HealthPanel.css` | **1.0 polish/system risk** — 25% of all font-size hardcodes in one file. Token-adoption sweep blocked by HealthPanel split. |
| 87 | `src/panels/LibraryPanel.css` | 1.0 polish/system risk — also blocked by LibraryPanel split |
| 79 | `src/AppShell.css` | 1.0 polish/system risk — same file defines the tokens but doesn't fully consume them |
| 68 | `src/panels/StoresPanel.css` | Not-now cleanup |
| 58 | `src/panels/OrganizePanel.css` | Not-now cleanup |
| 46 | `src/panels/CommunityPanel.css` | Not-now cleanup |
| 44 | `src/panels/AccountPanel.css` | 1.0 polish — F-6 just shipped, sweep before final |
| 36 | `src/panels/SyncPanel.css` | 1.0 polish — F-4/F-5 surface |
| 26 | `src/panels/PrepPanel.css` | Not-now |
| 26 | `src/panels/ExportPanel.css` | 1.0 polish — F-5 surface |
| 25 | `src/health-next/LibraryHealth.css` | **DELETE** (dead code; counts disappear when file deleted) |
| 21 | `src/panels/SettingsPanel.css` | Not-now |
| 21 | `src/panels/PracticePanel.css` | Not-now |
| 21 | `src/panels/BackupsPanel.css` | 1.0 polish — F-7 surface |
| 20 | `src/TrayApp.css` | 1.0 polish — chrome surface |

## Top 15 worst files — hardcoded hex colors

| Count | File | Risk class |
|-------|------|-----------|
| 134 | `src/panels/HealthPanel.css` | 1.0 polish/system risk — 16% of hex hardcodes in one file |
| 77 | `src/Onboarding.tsx` | **Active release risk** — first-impression surface, 9px / inline style hardcodes mix with hex; F-6 surface. Inline `<a style={{ color: ... }}>` at lines 1009, 1011 |
| 47 | `src/AppShell.css` | 1.0 polish |
| 46 | `src/AppShell.tsx` | 1.0 polish — chrome inline styles |
| 40 | `src/health-next/LibraryHealth.css` | **DELETE** |
| 31 | `src/panels/LibraryPanel.css` | 1.0 polish |
| 26 | `src/panels/CommunityPanel.css` | Not-now |
| 25 | `src/panels/AccountPanel.css` | 1.0 polish |
| 25 | `src/App.tsx` | 1.0 polish |
| 24 | `src/panels/HealthPanel.tsx` | **Active release risk** — token violations in active surface |
| 23 | `src/panels/PrepPanel.css` | Not-now |
| 22 | `src/panels/StoresPanel.css` | Not-now |
| 21 | `src/panels/BackupsPanel.css` | 1.0 polish |
| 20 | `src/panels/LibraryPanel.tsx` | Active risk |
| 17 | `src/camelot.ts` | 1.0 polish — Camelot wheel color taxonomy; semantically constants, may be acceptable |

## Brand-color token violations (specific, actionable)

23 hex literals where the corresponding token already exists in AppShell.css:27-30:

| Hex | Token | Violations | Files (subagent-traced) |
|-----|-------|-----------|--------------------------|
| `#E8A93E` | `--accent-orange` | 13 | `PermissionsGate.tsx:139`, `AppShell.tsx:100,110,519,1825`, `Onboarding.tsx:230,396`, `HealthPanel.tsx:115,149,3814`, `BackupsPanel.tsx:43`, `health-next:44` |
| `#D85C74` | `--accent-pink` | 5 | `AppShell.tsx:111,519,1825`, `HealthPanel.tsx:150`, `health-next:51` |
| `#6656B2` | `--accent-purple` | 5 | `AppShell.tsx:112`, `Onboarding.tsx:230`, `BackupsPanel.tsx:219`, `HealthPanel.tsx:148`, `health-next:58` |

**Verdict:** This is a regex-pattern sweep, not a rewrite — except that `Onboarding.tsx:230` mixes inline-style `style={{ color: "#E8A93E" }}` with `style={{ color: "#6656B2" }}` in a way that suggests the inline-style pattern is itself the smell. Inline color hardcodes in the first-launch surface are an active-release risk.

## Sub-12px font-size sites

62 occurrences across 18 files. Distribution:

| Count | File | Notes |
|-------|------|-------|
| 18 | `src/AppShell.css` | Highest concentration — chrome / sidebar / toolbar / kbd-pill / chip badges |
| 12 | `src/panels/HealthPanel.css` | Drilldown subtitle / sub-meta / count badges |
| 5 | `src/panels/LibraryPanel.css` | Cell sub-text, status bar |
| 4 | `src/components/BackupsTimeline.css` | Timeline scrubber labels (F-7 just shipped) — verify intent |
| 3 | `src/panels/PrepPanel.css` | Slice 1 — verify intent |
| 3 | `src/components/TaskCenter.css` | Activity row sub-meta — verify legibility post-S-5a 5.2 redesign |
| 2 each | TrayApp, Organize, Account, Commander, App | |
| 1 each | LibraryPanel.tsx, ExportPanel, WaveformRenderer, Toast, LibraryCoherenceChip, LibraryBulkActionBar, AccountTray | |

**S-6.5 closed 5 sub-floor sites in Onboarding.** That left 57 still on disk; current count is 62 (i.e. new sub-12px sites shipped during the F-1/F-3/F-7 sprints). The "sub-floor" sweep is incomplete and actively regressing.

## Sub-12px decision posture

- **Audit first, then sweep.** Some sub-12px sites are intentional (kbd pill, mono timestamps); others are not. A blanket bump fails native-feel.
- **Bar:** anything in primary content row, sub-meta, badge text, button copy must be ≥12px. Decorative chrome (kbd, traffic-light label) can stay lower.
- **Phase A2 deliverable:** an audited file:line list with a verdict per site (keep / bump / token-replace).

## Inline `style=` count

38 files with raw `style={{...}}` props. Not all bad — animation-driving styles, dynamic widths, etc. — but inline `style={{ color: "#E8A93E" }}` in `Onboarding.tsx` is a token-bypass smell. **Phase A2 audit:** triage which 38 sites are dynamic vs which are static-token-violations.

## Spacing / radius / shadow consumption

Tokens defined in AppShell.css:
- `--radius-sm: 6px`, `--radius-md: 10px`, `--radius-lg: 16px` (3 tokens; usage uncounted)
- `--blur: 12px`, `--blur-dialog: 20px` (2 tokens)
- No spacing token set (`--space-1`, etc.) defined

**Spacing/radius sweep is Phase A2 work.** Adding spacing tokens may be part of token-adoption sweep.

## Dark/light theme split

- Master-status referenced 715 `[data-theme="light"]` override duplications in Architecture Proposal 4. Not re-measured here (Phase A2).
- AppShell.css has light theme variants on the chip-source primitive (foundation.css:141-161) and on token re-defines (assumed but not enumerated).
- **Decision needed:** is light theme a 1.0 release feature? If yes, it gets parallel audit; if no, remove the `[data-theme="light"]` overrides before release.

## Risk classification (rewrite vs patch vs defer)

| Item | Class | Why |
|------|-------|-----|
| 23 brand-color hardcodes (token violations) | **Patch** | Tokens exist; regex sweep + visual diff. ~1 day. |
| `src/health-next/` deletion | **Patch** | Dead code; one rm -rf + commit. |
| `Onboarding.tsx` inline-style color | **Patch** | First-impression risk; consume tokens. ~2 hours. |
| 62 sub-12px sites audit | **Patch (post-audit)** | Per-site decision required first; can't blanket sweep. |
| Light theme decision | **Architectural** | Cannot patch a half-shipped feature. Phase B decision freeze. |
| 975 font-size hardcodes | **Bounded rewrite per file** | Adoption blocked by HealthPanel/LibraryPanel split. After D, the sweep proceeds in E. |
| 851 hex hardcodes (less the 23 brand-color cases) | **Bounded rewrite per file** | Same dependency on D. |
| Spacing-token system | **Defer post-1.0** | No tokens defined; introducing them is a new system, not a fix. |
| `[data-theme="light"]` overrides | **Bounded rewrite or defer** | Hinges on light-theme decision. |

## What this means for premium-bar

The token system was **a documented promise that the codebase didn't keep**. The bar for "best-in-class macOS-native" is not "we have tokens defined" — it's "every value in the build consumes the token system." We are not at that bar. Two paths to the bar:

1. **Adopt:** D split phase + E sweep brings the count from 975/851 to <100/<100.
2. **Delete:** if tokens won't actually be adopted, remove them so the system isn't lying about itself.

Path 1 is the only credible 1.0 stance for a desktop app at this price point.
