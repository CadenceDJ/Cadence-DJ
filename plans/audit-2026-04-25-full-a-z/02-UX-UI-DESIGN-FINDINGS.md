# UX / UI / Design Findings

## Evidence

- Screenshot: `runtime-library-mocked.png`
- Screenshot: `runtime-backups-mocked.png` (navigation mock did not reach Backups; retained as evidence of mocked browser limitation)
- Browser observation: first-launch "Let's Go" screen, populated library table, sidebar, feedback banner, command buttons.
- Source: `src/AppShell.tsx`, `src/panels/LibraryPanel.tsx`, `src/panels/BackupsPanel.tsx`, `src/Onboarding.tsx`, `src/health-next/LibraryHealth.tsx`, CSS count sweeps.

## Findings

1. Overall UX is below the stated Apple-level, category-defining DJ OS bar.
   - Evidence: `runtime-library-mocked.png`; mixed nav glyphs in `src/AppShell.tsx:97-115`; hardcoded design counts; user product-bar correction.
   - Severity: High.
   - Impact: Cadence currently reads as a polished, dense desktop web app more than a native macOS product Apple would study. The app is calm, but not yet astonishingly obvious, tactile, or inevitable.
   - Action: Run a focused product-design pass across first launch, shell, Library, Sync, Organize, Health, Backups, and Account. Raise hierarchy, reduce banner/chip noise, standardize icons/buttons, tighten spacing, make destructive/corrective flows feel intentionally native, and make DJ context visible without adding decoration.
   - Patch vs rewrite: bounded design rewrite.
   - Classification: 0.9.7 should-fix for beta impression; 1.0 blocker.

2. First launch is visually calm but too generic for a category-defining DJ OS.
   - Evidence: runtime first-launch screenshot; visible copy is only "Cadence", "YOUR MUSIC. YOUR RULES.", "Let's Go".
   - Severity: Medium.
   - Impact: The opening moment looks premium but does not prove DJ-specific value.
   - Action: Add subtle waveform/deck/library motion and personalize when account/DJ name is known.
   - Patch vs rewrite: local design patch.
   - Classification: 1.0 should-fix.

3. Library table density is useful, but the visual language mixes native utility with web-app glyphs.
   - Evidence: `runtime-library-mocked.png`; nav icon glyphs in `src/AppShell.tsx:97-115`.
   - Severity: Medium.
   - Impact: The app is functional but not fully Apple-native; symbols vary in weight and meaning.
   - Action: Standardize icons and row affordances; keep source chips but replace arbitrary glyphs.
   - Patch vs rewrite: design-system sweep.
   - Classification: 1.0 should-fix.

4. Sync and Organize do not present enough trust affordance for high-risk library/file operations.
   - Evidence: `src/panels/SyncPanel.tsx:161`, `src/panels/OrganizePanel.tsx:543-577`, source inspection of preview/apply paths.
   - Severity: Critical.
   - Impact: These workflows change DJ libraries and file locations. The current UX cannot compensate for unclear execution contracts, source-scoping risks, or missing runtime proof.
   - Action: Rework both flows around an explicit preview contract, source-qualified row identity, selected/affected counts, backup status, partial-failure language, and a done state that tells the DJ exactly what changed and where the undo/backup path is.
   - Patch vs rewrite: bounded workflow rewrite.
   - Classification: 0.9.7 blocker for function/trust; 1.0 blocker for full polish.

5. Feedback banner competes with the main table.
   - Evidence: `runtime-library-mocked.png`, banner sits directly under toolbar and spans the work surface.
   - Severity: Low-Medium.
   - Impact: Useful beta affordance, but it reduces perceived calm in the core table.
   - Action: Make it dismissible/persistent and less dominant after first session.
   - Patch vs rewrite: local patch.
   - Classification: 0.9.7 should-fix.

6. Backups copy is now directionally right in desktop source, but stale cloud copy remains elsewhere.
   - Evidence: `src/panels/BackupsPanel.tsx:251`, `src/Onboarding.tsx:932`, `src/panels/AccountPanel.tsx:949`.
   - Severity: High.
   - Impact: Users see inconsistent backup promises.
   - Action: Make all desktop copy say local-first + iCloud Drive mirror when available.
   - Patch vs rewrite: local patch.
   - Classification: 0.9.7 should-fix.

7. Static styling debt prevents true native polish.
   - Evidence: 975 hardcoded font sizes, 716 hex colors, 62 sub-12px font sizes, 525 inline styles.
   - Severity: Medium.
   - Impact: Inconsistent rhythm, color, and hierarchy accumulate across panels.
   - Action: Token adoption sweep after panel splits; introduce lint rule for static inline styles.
   - Patch vs rewrite: bounded design-system rewrite.
   - Classification: 1.0 blocker.

8. Backups destructive delete confirmation is weaker than the product trust bar.
   - Evidence: `src/panels/BackupsPanel.tsx:139` and inline confirm row source.
   - Severity: Medium.
   - Impact: Deleting local backups should feel more deliberate.
   - Action: Use a shared destructive confirm with date, type, path, local/iCloud explanation.
   - Patch vs rewrite: local patch.
   - Classification: 0.9.7 should-fix.

9. Health overview is split into `health-next/LibraryHealth`, creating a product-design and architecture mismatch.
   - Evidence: `src/AppShell.tsx:1971`, `src/health-next/LibraryHealth.tsx`.
   - Severity: Medium.
   - Impact: Overview and drilldowns risk visual/semantic drift.
   - Action: Promote it as `HealthOverview` inside a Health module split.
   - Patch vs rewrite: bounded rewrite candidate.
   - Classification: 1.0 blocker.

## Visual Quality Read

Cadence already has a strong dark premium base, but it is not yet visually or behaviorally excellent enough for the stated bar. The main risk is that the UI can read as a polished web dashboard rather than a native macOS DJ operating system: mixed glyphs, many chip styles, a large feedback banner, generic first-run language, and repeated hardcoded typography weaken coherence. The product should move toward calmer native controls, stronger source-aware workflow design, a more disciplined icon system, and fewer one-off decorative treatments.
