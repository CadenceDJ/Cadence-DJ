# 07 — Premium-Standards Addendum

These are the standards every A2 pass and every Phase B/C/D/E decision must measure against. Recorded here once so they don't drift.

---

## 1. Cadence locked product standard

Cadence must be:
- macOS-first now; Windows later.
- Best-in-class in UI, UX, flow, trust, functionality, feature depth, polish, longevity, usefulness, desirability.
- Apple/macOS-native in feel: calm, obvious, restrained, premium, fluid, coherent.
- DJ-native in wording.
- Trustworthy in every corrective/destructive workflow.
- Internally consistent across panels, counts, states, actions.
- Coded as if world-class people in every relevant role built it: staff/principal engineers, world-class product designers, native macOS app designers, QA leads, release engineers, operators, executives, skeptical investors, competitors looking for weakness.

**Operational rule:** "Works" ≠ "Excellent." If a surface is merely working but below the premium bar, the audit calls it out. If it should be rewritten, the audit says so. The audit does NOT protect weak structure because it currently passes.

## 2. Hardcoded / dynamic-system rule

Hardcoding is a long-term product and engineering risk, not a stylistic preference.

**Bar:**
- Typography, spacing, color, radii, chip treatments, button sizes, motion timing, repeated UI grammar must be tokenized / parameterized / systemized where appropriate.
- Hardcoded values may exist only when they are truly local, dynamic, or data-driven.
- If changing one visual or behavior rule would require hunting across many files: design-system failure.
- If a primitive exists but local surfaces keep bypassing it: architecture/product-quality issue, not a "polish task."

**Classification (every hardcode item gets one of these in A2.9):**
- release blocker
- 0.9.7 blocker
- 1.0 blocker
- bounded rewrite candidate
- token-system migration candidate
- safe defer (with rationale)

**Banned phrases in evidence files:** "sweep later," "polish pass," "post-launch cleanup" without rationale. Every defer carries a written justification.

## 3. No-monolith rule

**A file is not acceptable just because it still compiles.**

**Trigger criteria (any one):**
- Concern count ≥ 5 (distinct handler / state-group / domain).
- File > 1,200 lines AND about to add a sixth concern.
- Three or more places re-implement the same logic that the file owns.
- Type narrowing fights the shape regularly.
- Known-deferred limitation deferred ≥ 3 sprints sits in this file.

**A2 verifies for HealthPanel, LibraryPanel, AppShell, lib.rs:**
- What MUST split before 0.9.7 (real seam vs cosmetic).
- What MUST split before 1.0.
- What can defer (with the next-time-it-touches discipline of "stop and split first").
- What would become dangerous if the next patch landed without splitting.

**Hard rule:** if a future change would make a monolith worse, stop and propose a bounded split BEFORE writing that change.

## 4. Activity / Task Center truthfulness rule

**The user must always be able to answer truthfully: "is the app doing something for me right now?"**

For every long-running, CPU-intensive, GPU-intensive, disk-intensive, network-intensive, or large-IPC command:
- Activity / Task Center routing — required.
- Background-safe — UI responsive while command runs.
- Progress visible — honest progress events when emitted; honest spinner-only state when not.
- Terminal state honest — `markCompleted` / `markNeedsReview` / `markFailed` / `markCancelled` reflect actual outcome.
- Cancel truthful — cancel button doesn't lie about cancel; Activity stays `running` until Rust returns.
- No fake-cancel paths.
- No parent/child task noise that breaks Activity scannability.

**If any long-running flow violates these, it is named in `A2-3-activity-task-center-coverage.md` with a 0.9.7 / 1.0 / defer classification and patch path.**

## 5. Visual / premium-quality additions

### 5.1 Launch / welcome experience (1.0 work, evaluated post-A2)

A premium launch/welcome moment for signed-in users may be appropriate. Constraints:
- Tasteful, restrained, Apple-native, emotionally aligned with DJs.
- DJ name preferred; first name fallback.
- Not cheesy. Not slow. Not blocking access. Not vanity animation.

**A2.8 produces feasibility data** (DJ name vs first name availability paths; current first-launch state).
**Decision in Phase B; design + build in Phase E.**
**Not a 0.9.7 blocker** unless A2.6 finds current launch is actively harming first impression — in which case it gets reclassified.

### 5.2 Background orbs visual fidelity (audit explicitly)

Background orbs reportedly look low-resolution / pixelated. Apple-bar premium feel demands resolution-correct rendering on retina + high-DPI.

**A2.6 sub-pass investigates:**
- Where the orbs are rendered (file:line).
- Render technique (raster, gradient, blur, CSS, SVG, canvas, asset-based).
- Pixelation behavior on retina / 2x / 3x DPR.
- Whether the effect undermines premium feel measured against Apple-native peers (Logic Pro, Final Cut, Xcode, Spotlight).

**Possible fixes (classified per finding):**
- CSS/vector/gradient rewrite (most likely if currently raster).
- Asset replacement (higher-DPI source).
- Resolution scaling (canvas backing-store).
- Removal (if the effect itself is below the bar).
- Design-system background primitive (if recurring).

**Classification:**
- 0.9.7 blocker if visibly embarrassing in shipped app at retina.
- 1.0 blocker if it harms premium feel but not beta trust.
- Defer only if evidence shows the orb isn't visible OR isn't materially harmful.

**Hard rule:** pixelation is not "just aesthetic." Visual fidelity is part of product trust.

## 6. Ask-questions-when-needed discipline

Act autonomously where evidence is sufficient.

Ask focused questions when a decision is product-defining or irreversible:
- Removed-vs-rewritten on a flawed behavior.
- Premium animation: should it exist at all?
- Whether a user-facing product promise should change.
- Whether a broad rewrite blocks 0.9.7 or moves to 1.0.
- Whether a feature should be cut rather than patched.

**Do not ask routine permission.** Do ask when the choice materially affects product identity, release scope, or user promise.

## 7. Verdict discipline (applies to every A2 pass)

For each finding, the evidence file MUST record:
- File:line citation.
- Severity tier (T1 trust · T2 false state · T3 journey · T4 architecture · T5 premium-bar · T6 destructive · T7 process).
- Class (release blocker · 0.9.7 · 1.0 · bounded rewrite · patch · defer).
- Patch path (what code change closes it; estimated size).
- Why patch is sufficient OR why rewrite is required.
- Confidence (proven · likely · needs more evidence).

**No "looks fine" PASS.** A PASS is either (a) helper-test pinned, (b) Phase 1A/1B-rigor traced branch-by-branch, or (c) explicitly admitted "PASS pending runtime evidence."

## 8. What this addendum locks

- The rewrite watchlist (`05-`) is a floor, not a ceiling. A2 may add to it; A2 may not silently shrink it.
- Hardcoded debt is treated as structural. Sweep language without rationale is rejected.
- Every monolith is on probation; the next patch that doesn't split it must justify itself.
- Every long-running command answers the 7-question Activity contract.
- Visual fidelity is a release argument, not a polish argument.
- Phase B is the decision freeze; A2 produces evidence inputs; Phase B does not start until A2 is done or until a stop-condition fires.
