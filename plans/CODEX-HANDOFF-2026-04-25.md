# Codex Handoff — 2026-04-25

> Compact handoff so Codex can pick up Cadence 0.9.7 closeout without stale context. Read this first; then `plans/CADENCE-CURRENT-EXECUTION.md`, then `plans/CADENCE-OPERATING-STANDARD.md`, then verify against `git status` / `git log`.

## Current Repo Truth

- **Branch:** `main`
- **HEAD:** `e5c74c8` · `docs(pickup): handoff for cadence-c5-c3c14-cluster-0425 — Phase C engineering closed (11/12)`
- **Local commits ahead of `origin/main`:** **92** — do NOT push without explicit user confirmation.
- **Version:** `0.9.6` across all 5 version files.
- **Working tree (intentional uncommitted; do NOT mix into product commits):**
  - `M package-lock.json` — postcss `8.5.8 → 8.5.10` audit-fix; awaits its own `chore(deps)` commit.
  - `?? .claude/rules/` — system-loaded TS/Rust rules (user-controlled config). Do not touch.
  - `?? .codex/` — Codex tool's own config dir. Do not touch.
  - `?? AGENTS.md` — pre-existing untracked. Not session-authored. Do not touch.

`PICKUP.md`, `MEMORY.md`, `memory/session-*.md`, `.context/*` are **NOT execution truth** — see "Source-of-Truth Rules" below.

## Latest Closed Work

- `40af55d` · `fix(duplicates): C-3/C-14 preserve playlist refs during duplicate cleanup`
- `d18df73` · `chore(plans): mark C-3/C-14 cluster patched at 40af55d — playlist refs preserved during duplicate cleanup`

What landed:
- Duplicate cleanup now preserves playlist/crate refs where it is safe and deterministic.
- Frontend substitute helper `buildDupCleanupSubstitutes(clusters, decisions, scopeIds?)` added in `src/lib/duplicates.ts`; 10 unit tests at `tests/duplicateCleanupSubstitute.test.ts` pin emit / scope / dedup / out-of-range / self-keep invariants.
- Rust `remove_rekordbox_track_refs[_inner]` and `remove_serato_track_refs[_inner]` gained `substitutes: Option<HashMap<String, String>>`; both internal `trash_audio_files` callers pass `None` to preserve current behavior.
- Rekordbox preservation: UPDATE-with-NOT-EXISTS migrates `djmdSongPlaylist.ContentID` to kept track inside the existing `core::rb_conn::with_transaction`, deduping when kept already lives in the same playlist; the existing DELETE remains as fallthrough for unsubstituted leftovers. `djmdCue` and `djmdContent` deletes are intentionally NOT substituted.
- Serato preservation: new `substitute_or_remove_otrk_blocks` in `src-tauri/src/core/serato.rs` rewrites `pfil`/`ptrk` path-tag values to the kept path and dedups when the kept path is already present in the same file; falls through to the existing `remove_otrk_blocks` when substitutes are empty.
- 4 in-memory-SQLite Rust tests pin the rb UPDATE-with-NOT-EXISTS pattern; 5 Serato tests pin the otrk substitute behavior.
- Existing backup/snapshot/backup-abort behavior preserved unchanged.
- No broad `HealthPanel.tsx` split (R-1 still on the rewrite watchlist; not worsened).
- No atomicity rewrite (R-6 still deferred per A2-1/A2-4 evidence).

Earlier in this session (also closed): `131fd18` C-5 Backups Cleanup Activity-routed with per-item failure truth · `23b4e80` C-5 canon · `08e2c78` `/plan` and `/ultraplan` availability protocol added to operating standard.

## Verification

| Command | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npm test -- --run` | **174 / 174** passed (12 files) |
| `cargo test --lib` | **87 passed / 0 failed / 3 ignored** |
| `cargo check --lib` | clean; warnings unchanged from pre-session baseline (all pre-existing — none introduced by this work) |

Targeted greps (already exercised this session):
- All 6 dup-related JS callsites pass `substitutes` (`HealthPanel.tsx:1059, 1062, 2947, 2959, 3072, 3087`).
- UPDATE-with-NOT-EXISTS lives BEFORE the existing DELETE FROM djmdSongPlaylist (`lib.rs:4869` UPDATE → `:4881` DELETE).
- Both internal `trash_audio_files` callers updated.

## Remaining 0.9.7 Blockers

**Only one remains:**

- **C-13 — Cloud canon resolution.** Phase B product decision-pending; cannot start code work without the user's choice.

All other Phase C items are closed:
- **Patched (6):** C-1, C-5, C-9, C-10, C-11, C-12, plus the C-3 + C-14 cluster.
- **Refuted via HEAD re-verification (4):** C-4, C-6, C-7, C-8 — all already Activity-routed at HEAD; A2-3 audit cited section-header / IPC lines instead of the `addTask` line a few lines earlier.

After C-13 ships, the release gate is exclusively **A1** (wrong-account `cadence://` deep-link mismatch retest) + **4.2** (3-method auth retest with screenshots) — both BLK on a notarized binary (≥ 5 days). Escape valves: signed-beta-build cut today; Tauri integration-test deep-link harness (S-8 8.7).

## C-13 Decision Needed

The cloud canon question: Cadence ships a cloud-backup surface today that points at both an iCloud Drive path and an R2 client. There is no formal product story for "which destination, when, and why." Before code work can land, the user must pick one of:

### Option 1 — iCloud-only for 0.9.7; remove/hide R2 client paths
- **Product clarity:** highest. One destination, no user-facing choice, matches macOS-native expectation.
- **Engineering risk:** low — remove or hide the R2 client paths in `cloudBackup.ts` + `core/backup.rs`; existing iCloud writeback path already proven.
- **Release risk:** low — fewer surfaces to validate before ship.
- **Likely effort:** ~2–4 hours code + 1 hour copy/UX cleanup.

### Option 2 — Formal dual destination with explicit user choice
- **Product clarity:** medium. Two paths force a settings UI and clear "what does this do" copy.
- **Engineering risk:** medium — both paths must reconcile with backup discovery, restore UX, and per-destination error surfacing; doubles the number of integration tests needed.
- **Release risk:** medium-high — most surface area to validate; UI copy and discovery flows can drift.
- **Likely effort:** ~1.5–2 working days code + UX + tests.

### Option 3 — Hide/defer cloud surface until 1.1
- **Product clarity:** medium. Beta ships local-only; cloud is a 1.1 surface.
- **Engineering risk:** low — gate the cloud entry points behind a feature flag and hide UI; existing backups remain local-only.
- **Release risk:** lowest — smallest 0.9.7 surface; trades feature scope for ship velocity.
- **Likely effort:** ~3–5 hours flag + UI hiding + copy revision.

## Recommended Codex First Task

1. Verify current repo truth from `git status --short`, `git log --oneline -10`, `git rev-parse HEAD`. Confirm HEAD is `e5c74c8` and working tree matches the four uncommitted/untracked items above.
2. Inspect the C-13 cloud/backup code paths:
   - `src/lib/cloudBackup.ts` (frontend wiring + UI calls)
   - `src-tauri/src/core/backup.rs` (Rust backup primitives, iCloud + R2 paths)
   - `src/panels/BackupsPanel.tsx` (UI surface — note this file already shipped C-5 this session at `:492-545`)
   - any R2 client / signing / config code referenced from `core/backup.rs`
3. Compare the three C-13 options against what is actually in the code: which paths exist, which UX exists, which paths are dead/half-wired, which would require what work to remove vs. formalize vs. hide.
4. **Recommend one path** with a 1-paragraph rationale grounded in code evidence.
5. **Do NOT code until the user approves the chosen path.** Stop after the recommendation; wait for go-ahead.

## Source-of-Truth Rules

Codex should read first, in order:
1. `plans/CODEX-HANDOFF-2026-04-25.md` (this file)
2. `plans/CADENCE-CURRENT-EXECUTION.md`
3. `plans/CADENCE-OPERATING-STANDARD.md`
4. Actual repo truth — `git status --short`, `git log --oneline -10`, targeted `rg`/`sed -n`.

Codex must NOT use as execution truth:
- `PICKUP.md`
- `MEMORY.md`
- `memory/session-*.md`
- `.context/*` (TRUTH.md / ISSUES.md / DECISIONS.md / VERIFY.md — all banner-stamped low-trust)
- `plans/archive/superseded-2026-04-25/*`
- Any other archived / stale guidance.

## Quality Rules (binding)

- **Clean architecture over patch stacking.** If structure is wrong, propose a bounded rewrite — do not stack patches.
- **No stale-file reads.** Always re-verify cited line numbers from HEAD before patching.
- **No mixed commits.** Each commit one concern. Code, plans, deps, style each get their own commit.
- **No release mechanics** (version bump, changelog finalize, tag, build artifacts) **until C-13 is resolved AND committed.**
- **No product work without verification.** Run `npx tsc --noEmit` + `npm test -- --run` + `cargo test --lib` (and `cargo check --lib` for Rust touches) before claiming done.
- **World-class UX / UI / code standard remains active.** Beauty through discipline, not decoration. Trust and clarity before destructive actions are non-negotiable.
- **Push:** never without explicit user confirmation.
- **Git identity for Cadence:** `hello@cadencedj.com` (already configured).
- **No Co-Authored-By tags. No Anthropic / Claude references in anything we build.**
