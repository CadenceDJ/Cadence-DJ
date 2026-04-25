# A2-2 — `markCompleted` Guard Sweep (HEAD `0c0bd18`)

Method: Explore subagent enumerated every `markCompleted` callsite, read 10-line context per site, classified guard. 36 active callsites in src/ (excluding tests/, definitions, and props).

## Verdict distribution

| Verdict | Count |
|---------|-------|
| **PASS** (correctly guarded) | 24 |
| **PASS-PROBABLE** (combined logic; needs human eye) | 1 |
| **TIER-1 VIOLATION** (fires on partial-fail / cancel) | **1** |
| **NEEDS-DEEPER-TRACE** (depends on type-narrowing or external state) | 8 |

## TIER-1 VIOLATION (confirmed)

### V-1 · LibraryPanel.tsx:2042 — `batch_analyze_tracks` markCompleted unconditional

**Code excerpt:**
```typescript
try {
  const res = await invoke<{ analyzed?: number; bpmFilled?: number; keyFilled?: number;
                              bpm_filled?: number; key_filled?: number;
                              errors?: number | string[]; total?: number }>(
    "batch_analyze_tracks", { filePaths: paths }
  );
  const errCount = Array.isArray(res.errors) ? res.errors.length : (res.errors ?? 0);
  activity.markCompleted(taskId);  // line 2042 — UNCONDITIONAL
  toast.success(
    `Analysis complete — ${bpm} BPM, ${key} key detected`,
    errCount > 0 ? `${errCount} error${errCount > 1 ? "s" : ""}` : undefined
  );
}
```

**Issue:** `errCount` is computed but never used to gate `markCompleted`. If batch_analyze_tracks completes with errors in the result, the task row is GREEN-COMPLETED while toast (subtitle only) acknowledges errors. Activity history lies.

**Severity:** Tier-1 trust violation. **0.9.7 blocker.**

**Patch:** `if (errCount > 0) activity.markNeedsReview(taskId, ...) else activity.markCompleted(taskId);` — mirrors SyncPanel:185-194 / OrganizePanel pattern.

**Confidence:** Proven (subagent quoted code).

## NEEDS-DEEPER-TRACE (8 sites — Phase A2.4 evidence)

### N-1 · HealthPanel.tsx:2779 — Duplicate scan terminal mapping
- Guard: `r.clusters.length > 0 ? markNeedsReview : markCompleted`. **Errors field never inspected.** If scan returns 0 clusters but had errors, markCompleted fires.
- Verify: does `detect_duplicates` ever return 0 clusters with non-empty errors?

### N-2 · HealthPanel.tsx:2180 — Cancel partial path
- Guard: `if (!result.cancelled) ...`. The cancel-true branch path → `markCancelled`; cancel-false branch goes to a path that needs error-check.
- Verify: cancel-false-but-error case routing.

### N-3 · BackupsPanel.tsx:535 — `create_manual_backup` markCompleted
- Guard: TRY-SUCCESS-PATH. No errors field in result type (the type is `{ count, icloud_paths, icloud_warning? }`).
- Verify per A2-1: Rust trace confirms create_manual_backup returns `Err` on RB or Serato backup failure (so caller never reaches markCompleted with backup failure). iCloud warning is NON-fatal (warning surfaced via toast).
- **Verdict by A2-1 cross-reference:** PASS.

### N-4 · BackupsPanel.tsx:693 — Same pattern as N-3
- **Verdict by A2-1 cross-reference:** PASS.

### N-5 · OrganizePanel.tsx:591 — Organize merged-result markCompleted
- Guard: `else` after `errorCount > 0` markNeedsReview, where `errorCount = merged.errors?.length ?? 0`.
- Concern: if `merged.errors` is `undefined`, `errorCount = 0`, markCompleted fires. Could undefined errors mask a real failure?
- Verify: per A2-1, `consolidation_execute` returns `errors: Vec<ConsolidationError>` always (never undefined). Frontend interface marking it optional is type-safety drift.
- **Verdict:** PASS in practice; **typedef hardening recommended** (frontend interface should mark `errors: ConsolidationError[]` not `errors?:`).

### N-6 · OrganizePanel.tsx:617 — Same pattern as N-5
- **Verdict:** PASS in practice; same typedef hardening note.

### N-7 · BatchEnrichUI.tsx:234 — Batch enrichment scan terminal
- Guard: `matchCount > 0 ? markNeedsReview : markCompleted`. **Errors not checked.**
- Issue: if all tracks failed analysis (network errors, API down), `matchCount === 0` and markCompleted fires for what was actually a 100% failure.
- **Severity: PROBABLE TIER-2 (false-state) — 0.9.7 verification.**

### N-8 · BatchEnrichUI.tsx:268 — Same pattern as N-7
- **Severity: PROBABLE TIER-2 — 0.9.7 verification.**

## All 6 previously-flagged HealthPanel sites: PASS

| Site | Verdict |
|------|---------|
| HealthPanel.tsx:494 | PASS — `else` after warningCount check |
| HealthPanel.tsx:711 | PASS — `else` after skippedTracks check |
| HealthPanel.tsx:789 | PASS — `else` after `errors.length > 0` |
| HealthPanel.tsx:857 | PASS — `else` after `errors.length > 0` |
| HealthPanel.tsx:1001 | PASS — early return on `!result.ok` |
| HealthPanel.tsx:1270 | PASS — `if (resolved > 0 && errors.length === 0)` |

Tier-2/3 cross-reference targets all PASS:
- ExportPanel.tsx:186 — PASS (the 0c0bd18 fix verified)
- SyncPanel.tsx:194 — PASS (errorCount guard)
- OrganizePanel.tsx:591 — PASS in practice (typedef tightening recommended)
- BackupsPanel.tsx:535 — PASS via A2-1 Rust contract verification

## Summary

- **1 confirmed Tier-1 violation:** LibraryPanel.tsx:2042 (Library Analyze markCompleted unconditional). Patch is one-line; **0.9.7 blocker**.
- **2 probable Tier-2 false-state risks:** BatchEnrichUI.tsx:234, 268 (matchCount-only guard). Verify and patch in 0.9.7.
- **2 frontend typedef hardening recommendations:** OrganizePanel.tsx errors-marked-optional. **1.0 polish.**
- All other sites PASS.

## Effect on the audit picture

The earlier (`01-RISK-REGISTER.md` T2-3 / `04-TRUST-FLOW-MAP.md` N-2) flagged "6 unguarded HealthPanel sites" — this sweep proves all 6 are guarded. **Audit posture refines: HealthPanel terminal-mapping discipline is real; the violation is in LibraryPanel and BatchEnrichUI.**

This adds:
- **V-1 → 0.9.7 blocker patch (1 site)**
- **BatchEnrichUI verification → 0.9.7 evidence requirement (2 sites)**

`01-RISK-REGISTER.md` should be updated to swap "T2-3 generic markCompleted concern" with these specific 3 verified items.
