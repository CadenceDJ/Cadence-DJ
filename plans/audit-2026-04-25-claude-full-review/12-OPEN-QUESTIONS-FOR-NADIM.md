# Open Questions for Nadim

Only blocking questions. Each: **why it matters · default if unanswered · what changes if you override.**

---

## Q1. Cloud canon final decision (R-4 / C-13 closure)

**The decision** between three product paths for desktop backup destination, post C-13 frontend cleanup:

- **Option A — iCloud-only:** Remove `upload_file_to_url`, `prepare_cloud_backup`, `delete_temp_file` from `generate_handler!`. Delete `src/lib/cloudBackup.ts`. Drop `r2.cloudflarestorage.com` from host whitelist. Cleanest seam. Forfeits future cloud without re-engineering.
- **Option B — Formalize dual destination:** Keep both, add explicit user choice per backup, encryption at rest, restore from either, billing tie-in. ~6 weeks of work. Targets 1.1.
- **Option C — Hide cloud until 1.1:** Gate `upload_file_to_url` and `prepare_cloud_backup` behind `import.meta.env.DEV`. Remove from production `generate_handler!`. Keep code. Drop R2 host. Re-expose at 1.1 with Option B's UX.

**Why blocking:** affects the 0.9.7 patch list (#5 in `10-ROADMAP-TO-0.9.7.md`), the cleanup map (`06-CLEANUP-AND-STALE-FILES.md`), and the dormant-code disposition. All three patches are different.

**Default if unanswered:** **Option A.** Closes the seam fastest. Matches the C-13 commit message ("make iCloud mirror the 0.9.7 backup canon"). Forces a clean re-design at 1.1 if cloud comes back.

**What changes if you override:** Option B = ~6 weeks of work in 1.1; for 0.9.7 we still default to Option A's surface tightening, then revive at 1.1. Option C = same patches as A for 0.9.7 surface, but `cloudBackup.ts` and the Rust commands stay in code behind a flag (no delete).

---

## Q2. OrganizePanel uncommitted disposition

**The problem:** `git status --short` shows `M src/panels/OrganizePanel.tsx` (+150/−38) and `M src/panels/OrganizePanel.css` (+87). Substantial uncommitted work.

**Why blocking:** RC cut requires a clean working tree (or a deliberate include). Need to know:
- Is this exploratory work to stash?
- Is this in-progress work to finish + commit before 0.9.7?
- Is this rejected work to revert?

**Default if unanswered:** **Stash** (assume exploratory; protect the work but don't ship it). I will not commit, push, finish, or revert without explicit direction.

**What changes if you override:** Finish + commit if release-bound (delays RC by however long the work needs to land cleanly). Revert if rejected (instant).

---

## Q3. 0.9.7 should-fix scope

**The decision** between two sizings of the 0.9.7 should-fix wave:

- **Minimal (afternoon):** items 1-6, 9, 14-15 from `10-ROADMAP-TO-0.9.7.md`. Trust copy + cargo + Health legibility + dev hygiene. ~30 min of work; high-leverage trust wins; A1/4.2 gate is the only delay.
- **Standard (1-2 days):** all 17 items in the should-fix list. Includes Activity nav-item dot, Organize SourceChip + row height, Diagnostics export, plans hygiene. More polish; same A1/4.2 gate.

**Why blocking-ish:** the cut sequence depends on this. If "Minimal," patches land today; A1/4.2 retest is the only path forward. If "Standard," ~1-2 days of additional engineering before RC cut.

**Default if unanswered:** **Standard.** Diagnostics export (#13) is high-leverage for the closing-beta loop; deferring it costs the most over time.

**What changes if you override:** "Minimal" = skip Diagnostics, Activity nav-item dot, Organize cleanup; ship with those as 1.0 should-fix instead. RC cut happens 1-2 days sooner.

---

## Q4. Codex audit folder retention

**The decision:** what to do with `plans/audit-2026-04-25-full-a-z/` going forward.

- Keep it intact alongside the new `audit-2026-04-25-claude-full-review/` folder, with cross-references.
- Fold its findings into the new folder + archive.
- Delete it (its supporting evidence — runtime PNGs and observations.json — could move into the new folder).

**Why ask:** several Codex claims are stale at HEAD (cataloged in `00-CLAUDE-AUDIT-SUMMARY.md` and `10-ROADMAP-TO-0.9.7.md`). Future agents reading both folders will see the conflict; the question is whether explicit cross-references in the new folder are sufficient, or the older folder should be subordinated.

**Default if unanswered:** **Keep both, mark Codex's `00-AUDIT-SUMMARY.md` with a banner** noting the stale claims that have since been HEAD-verified by this audit. Don't delete the runtime evidence — it's reusable as the first baseline for the runtime testing protocol.

**What changes if you override:** "Fold" requires a few hours to merge findings; "Delete" loses runtime PNGs that are the cleanest existing evidence baseline.

---

## Q5. Diagnostics export scope

**The decision:** scope of the Diagnostics export bundle if it's in-scope for 0.9.7.

- **Minimal:** app version, OS, library counts, last 50 task records, build SHA. JSON only.
- **Rich:** above + last 20 console errors + recent IPC error patterns + Activity timeline + screenshot of current panel + redacted preferences.
- **Streaming:** above + a real-time "Begin debug capture" toggle that records 60s of activity + IPC events to a single bundle.

**Why ask:** the build cost differs by ~3× between Minimal and Streaming.

**Default if unanswered:** **Rich** (~1 day build cost). High leverage for beta loop without the engineering cost of streaming capture.

**What changes if you override:** "Minimal" ships in <0.5 day. "Streaming" defers to 1.0.

---

## Q6. Playwright runtime harness — implement now or document only?

**The decision:** does this audit pass include landing the runtime harness implementation (the shim + driver + first baseline screenshots)?

- **Document only (this audit's deliverable as-is):** `07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md` is the artifact; implementation is a follow-up `chore(qa): add runtime-audit harness` PR.
- **Implement now:** add `scripts/runtime-audit/mock-tauri.js` + `run.mjs` + `npm i -D @playwright/test`; capture first baseline screenshots into `tests/runtime-baselines/`. ~0.5 day.

**Why ask:** the audit was tagged "no product code changes." Adding a `scripts/` harness is borderline — not product code, but a real artifact that ships.

**Default if unanswered:** **Document only.** This audit's scope was explicitly read-only. Implement in a follow-up PR after Q1 / Q2 / Q3 lands.

**What changes if you override:** "Implement now" produces real screenshots + observations file from this session, gives the next agent reproducible baselines.

---

## Q7. R-7 / R-9 / R-10 priority within 1.0

**The decision:** ordering and inclusion of secondary rewrites within 1.0:

- **R-7 Health Overview canonicalization** — duplication between `HealthPanel.tsx` and `health-next/LibraryHealth.tsx`. Cost: 0.5 week.
- **R-9 AppShell.tsx provisional split** — 2,419 lines (under threshold but rising). Cost: 1 week.
- **R-10 Virtualized-list primitive** — extract after R-1, R-2 stabilize. Cost: 1 week.

**Default if unanswered:** **R-7 in Phase D**, **R-10 in Phase F** (after monoliths split, before perf), **R-9 deferred to 1.1** unless AppShell crosses 3,000 lines during D / E. This is the sequencing baked into `11-ROADMAP-TO-1.0.md`.

**What changes if you override:** R-9 in 1.0 = +1 week to Phase E. R-7 deferred = duplication compounds; one drilldown change can land inconsistent.

---

## Q8. Practice Mode + Community Panel — ship-quality or hide for 0.9.7?

**The decision:** both panels are in the sidebar; both are skeletal (Practice 425 lines, Community 511 lines). Operating standard says "Panel is present in the sidebar but provides no real value → consider hiding or gating."

- **Ship as-is (status quo):** beta users see them; expectations are calibrated by the BetaNote pattern.
- **Hide until 1.0 / 1.1:** comment out from `AppShell.tsx` nav array; add to changelog.

**Why ask:** "every panel must be judged on BOTH visual quality AND functional depth" is in the operating standard. Practice + Community don't pass that bar today.

**Default if unanswered:** **Ship as-is for 0.9.7** with the existing BetaNote pattern. Re-evaluate at 1.0 — if they're not headlined-feature-level by Phase E, hide for 1.0 ship and target 1.1 reveal.

**What changes if you override:** "Hide" = small AppShell change; nav becomes tighter; some beta users notice the absence; 1.1 reveals are crisper.

---

## Q9. Auth A1 escape valve — ship 0.9.7 with Tauri integration test in lieu of notarized retest?

**The decision:** A1 + 4.2 are BLK on a notarized binary (5+ days). Two escape valves:

- **Cut signed beta build today** — partial signature; faster turn; covers most validation.
- **Tauri integration-test deep-link harness (S-8 8.7)** — programmatic deep-link receipt test that doesn't need a notarized binary.

**Why ask:** if A1 + 4.2 are the only true blockers and the binary cycle is the long pole, escape valves matter.

**Default if unanswered:** **Pursue both.** Signed beta build covers visual / flow validation. S-8 8.7 integration test covers the deep-link receipt code path. Both improve confidence; neither replaces a final notarized RC retest before ship.

**What changes if you override:** "Notarized only" = wait 5+ days. "Signed beta only" = faster but A1 mismatch interception still depends on a code path that doesn't exist today.

---

## Q10. Should this audit's `00-CLAUDE-AUDIT-SUMMARY.md` become the new canonical entry point for 0.9.7 work?

**The decision:** Today, `plans/CADENCE-CURRENT-EXECUTION.md` is the load-bearing read-first for sessions. This audit's `00-CLAUDE-AUDIT-SUMMARY.md` agrees with it but corrects several Codex claims.

- **Keep CADENCE-CURRENT-EXECUTION.md as the single read-first.** Update it to point to this audit folder for the broader review.
- **Promote `00-CLAUDE-AUDIT-SUMMARY.md` as a sibling read-first.** Both files at the top of the cascade; agents read both.

**Default if unanswered:** **Update `CADENCE-CURRENT-EXECUTION.md`** with a banner pointing to this audit folder for the broader review, but keep CADENCE-CURRENT-EXECUTION.md as the single read-first source. One source of truth at the top.

**What changes if you override:** "Promote" = lower the read-first cost for context-heavy questions but doubles the maintenance surface.

---

## Summary

If you skim only one section: **Q1 (Cloud canon) + Q2 (Organize uncommitted) are the two true blockers for the 0.9.7 cut.** Defaults on Q3-Q10 are aggressive-but-defensible; named overrides change the work, not the directional plan.
