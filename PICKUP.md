# Cadence Session Pickup — 2026-04-07

**Session keyword:** `cadence-v095-shipped`
**Branch:** `main`
**Version:** 0.9.5
**Working tree:** Clean

---

## What Was Completed (18 commits)

### Release Build
- v0.9.5 built, code-signed, Apple-notarized, stapled
- DMG: `src-tauri/target/release/bundle/dmg/Cadence_0.9.5_aarch64.dmg` (10MB)
- Binary stripped, LTO, opt-level 3 — no debug symbols

### Bug Fixes
- `8d5cdb1` — Fixed hexToRgb color bug: 4/6 health cards rendering gray (CSS var refs replaced with hex)
- `8d5cdb1` — Cleaned ~40 em-dash "—" fallbacks from library table cells → blank
- `8d5cdb1` — Removed ~20 pixelated colored box-shadow halos across 8 CSS files
- `254e62a` — Backup restore now offers "Back Up First" safety button before replacing library
- `e9dacd0` — Export size estimate shows GB for large collections
- `ec02473` — Replaced personal email with public hello@cadencedj.com in MusicBrainz User-Agent

### Visual Quality
- `ae6c85c` — Removed all circular ambient orb backgrounds app-wide
- `d70d11d` — Strengthened glass material (6%), borders (10%), sidebar contrast
- `6fce2b2` — Strengthened topbar background, search bar contrast, table row alternation
- `a4499fc` — Glass shadow tokens used consistently across health surfaces

### Dev Tooling
- `7cdc7f5` — Expanded smoke test to 16 functions (all health drilldown data pipelines)
- `778f862` — Cold-launch health diagnostic confirms persisted analysis loads on mount

### Trust Labels
- `8d5cdb1` — Added 4 BetaNote labels to health drilldowns (Missing Files, Duplicates, Sync Conflicts, Low Quality)
- All 13 panel surfaces now have honest limitation labels

### Documentation
- `3214cca` — Consolidated brain files into single canonical `plans/current-plan.md`
- `9e6ac89` — Comprehensive beta audit spec (what every surface must do)
- `f7919db` + `7980a5a` — Launch-control document with per-surface readiness matrix
- `939b378` — Version bumped to 0.9.5 across all 7 locations + changelog entry

### Deep Audit (3 parallel agents)
- 123 Tauri commands documented with read/write/destructive status
- 16 frontend panels audited function-by-function
- 22 views mapped with full AppShell routing
- Results in agent output files (not committed — too large)

### Security Audit
- AgentShield Grade A (96/100)
- No hardcoded secrets in source
- Entitlement secret: compile-time env var, panics if missing in release
- All dev-only code behind proper guards
- npm audit: 0 vulnerabilities

---

## What's Still Pending

### Human-Gated Verification (not yet done)
1. Health drilldown rendering with real data (navigate to Missing Files/Duplicates)
2. MusicBrainz enrichment e2e (select tracks → Enrich → confirm metadata)
3. Backup restore dialog appearance (click Restore → see "Back Up First" → Cancel)
4. Waveform uncached track (load track without ANLZ → error/retry state)
5. Health Overview card colors (confirm 6 distinct accents on cold launch)
6. Compound visual quality (navigate through all surfaces)

### Website Updates (in progress in other terminal)
- Upload v0.9.5 DMG to download server
- Update download page version + link
- Update changelog page with Apple-style release notes
- Send announcement email to beta users
- Ensure version consistency across site

### Token Consistency Debt
- ~112 hardcoded glass/border rgba values across panels should use tokens
- Not user-facing — internal quality improvement for post-beta

### Accepted Beta Limitations (shipping honestly)
- "Find Similar Tracks" shows toast only (no actionable list view)
- Generated cues not persisted to ANLZ files (session-only)
- USB export: audio only, no ANLZ data (DJs must analyze in rekordbox)
- Column picker only via right-click (no button)

### Deferred Proposals
- Health Overview / Library Health IA merge
- Sync track exclusion UI
- Batch upgrade for low-quality tracks
- Full dual-deck practice mode

---

## Blockers or Failures

None. All builds succeeded. Notarization accepted.

---

## Suggested Next Steps

1. **Website updates** — being handled in the other terminal session
2. **Human verification pass** — 13 minutes total, 6 checks listed above
3. **Token consistency sweep** — `grep -rn "rgba(255,255,255,0.0[2-9])" src/panels/*.css` finds ~112 candidates
4. **Stale doc archival** — `plans/V094-SESSION-HANDOFF-*.md`, `plans/V094-DEEP-AUDIT.md`, etc.
5. **Push to origin** — 18 commits on main ahead of remote

---

## Environment State

- **Branch:** main @ `11db9ba`
- **Uncommitted:** None (clean tree)
- **Dev server:** Not running (killed for release build)
- **Release DMG:** `src-tauri/target/release/bundle/dmg/Cadence_0.9.5_aarch64.dmg`
- **Notarization ID:** `d7572346-ff04-4b46-8c29-288acfc4c311` (Accepted)
- **Smoke test:** 16/16 pass on 41K library
- **Cold-launch health:** Verified working (46,865 issues loaded from persisted analysis)

---

## Key Files

| File | Purpose |
|------|---------|
| `plans/current-plan.md` | Canonical app truth |
| `plans/BETA-LAUNCH-MATRIX.md` | Screen-by-screen launch readiness |
| `docs/superpowers/plans/2026-04-06-beta-launch-plan.md` | Launch-control document |
| `docs/superpowers/specs/2026-04-06-cadence-beta-audit-plan.md` | What every surface must do |
| `plans/V094-QUICK-RESUME.md` | Quick resume guide |
