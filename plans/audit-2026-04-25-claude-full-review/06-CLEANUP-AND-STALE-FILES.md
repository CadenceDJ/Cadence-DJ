# Cleanup & Stale Files

No deletions in this audit. This is a mapping document. Each file is classified: **AUTHORITATIVE / SAFE-AS-IS / STALE-MARK / ARCHIVE-AT-0.9.7 / DELETE-AT-1.0 / DELETE-NOW (with confirmation)**. Action means future, after explicit user approval.

---

## A. Plans / guidance files (root of `plans/`)

| Path | Class | Reason |
|---|---|---|
| `plans/CADENCE-CURRENT-EXECUTION.md` | **AUTHORITATIVE** | Compact, fast-load, branch-off-here. Updated 2026-04-25. |
| `plans/CADENCE-OPERATING-STANDARD.md` | **AUTHORITATIVE** | Operating discipline. Recently updated. |
| `plans/CADENCE-MASTER-STATUS.md` | **STALE-MARK** | Numerics superseded 2026-04-25. Per `CADENCE-CURRENT-EXECUTION.md` line 60, points 4 in the cascade. Add a banner header noting the supersession; do not delete. |
| `plans/product-north-star.md` | **AUTHORITATIVE** | Product vision. |
| `plans/CODEX-HANDOFF-2026-04-25.md` | **ARCHIVE-AT-0.9.7** | Cross-tool handoff doc; specific to today's session. Will be obsolete once 0.9.7 ships. |
| `plans/RESTART-HANDOFF-2026-04-25.md` | **ARCHIVE-AT-0.9.7** | Same. |
| `plans/AUTONOMOUS-WORK-REVIEW.md` | **ARCHIVE-AT-0.9.7** | Pre-release audit artifact. Subsumed by `audit-2026-04-25-pre-release/` evidence. |
| `plans/AUDIT-PHASE-1A-EVIDENCE.md` | **ARCHIVE-AT-0.9.7** | Subsumed by `audit-2026-04-25-pre-release/evidence/A2-*`. |
| `plans/AUDIT-PHASE-1B-EVIDENCE.md` | **ARCHIVE-AT-0.9.7** | Same. |
| `plans/ARCHITECTURE-PROPOSALS.md` | **SAFE-AS-IS** | Append-only architecture log. Keep. |
| `plans/audit-2026-04-25-full-a-z.zip` | **DELETE-AT-1.0** | Zipped artifact of `audit-2026-04-25-full-a-z/` folder; redundant once folder is committed. |

---

## B. Audit folders

| Path | Class | Reason |
|---|---|---|
| `plans/audit-2026-04-25-pre-release/` | **AUTHORITATIVE** (until 1.0) | Phase A0–A2 evidence; feeds blocker list in `CADENCE-CURRENT-EXECUTION.md`. |
| `plans/audit-2026-04-25-full-a-z/` | **SUPPORTING EVIDENCE** | Codex's full A–Z audit. Several claims are stale at HEAD (see `00-CLAUDE-AUDIT-SUMMARY.md`). Keep but cross-reference from the new audit. |
| `plans/audit-2026-04-25-claude-full-review/` (this folder) | **AUTHORITATIVE** | This audit. |
| `plans/audit-2026-04-21-beta-readiness/` | **ARCHIVE-AT-0.9.7** | Pre-release discovery. Superseded by 2026-04-25 audits. |
| `plans/context-diet-2026-04-25/` | **ARCHIVE-AT-0.9.7** | Hygiene planning subfolder; once cleanup completes, archive. |
| `plans/guidance-hygiene-2026-04-25/` | **ARCHIVE-AT-0.9.7** | Working folder for `.context/` stub migration. Archive after completion. |

**Recommendation:** at 0.9.7 ship, create `plans/archive/0.9.7-ship/` and move all ARCHIVE-AT-0.9.7 items into it. Update `plans/archive/README.md`.

---

## C. Archive folder

| Path | Class | Reason |
|---|---|---|
| `plans/archive/v0.9.4/` | **SAFE-AS-IS** | Historical reference. |
| `plans/archive/v0.9.5/` | **SAFE-AS-IS** | Same. |
| `plans/archive/superseded-2026-04-25/` | **SAFE-AS-IS** | Marked stale per `CADENCE-CURRENT-EXECUTION.md:71-72`. |
| `plans/archive/README.md` | **AUTHORITATIVE** | Archive policy. Enforce strictly. |

---

## D. Project root files

| Path | Class | Reason |
|---|---|---|
| `CLAUDE.md` | **AUTHORITATIVE** | Project rules. |
| `AGENTS.md` | **SAFE-AS-IS** | Codex-side mirror of CLAUDE.md (different terminology). Harmless. |
| `WHERE.md` | **STALE-MARK or DELETE-AT-1.0** | Cites archived `plans/current-plan.md`. Either update to point to `CADENCE-CURRENT-EXECUTION.md`, or delete after 1.0. |
| `PICKUP.md` | **STALE-MARK** | Tooling-required file, banner-stamped, not execution truth. Per `CADENCE-CURRENT-EXECUTION.md:65-68`. |
| `VERSION` | **AUTHORITATIVE** | Version source-of-truth. |
| `README.md` | **SAFE-AS-IS** | Project README. |
| `gen_icons.py` | **STALE** | Hardcoded path `/Users/nadim/Projects/Cadence_v0.5.2/...` (line 6). Update or archive. |
| `launch-cadence-dev.command` | **STALE** | Wrong path. Update or replace with `.vscode/tasks.json` task. |
| `reset.sh` | **SAFE-AS-IS** | Useful for QA. |
| `email-beta-update.html` | **ARCHIVE-AT-0.9.7** | Beta marketing template; obsolete once beta closes. |

---

## E. `.context/` directory

Per `CADENCE-CURRENT-EXECUTION.md:65-69`, **none of these are execution truth:**

| Path | Class | Reason |
|---|---|---|
| `.context/TRUTH.md` | **STALE-MARK** | Redirect stub; banner-stamped. |
| `.context/ISSUES.md` | **STALE-MARK** | Redirect stub. |
| `.context/DECISIONS.md` | **SAFE-AS-IS** | Append-only history; useful reference. |
| `.context/VERIFY.md` | **STALE-MARK** | Checklist starter, banner-stamped. |

**Recommendation:** add a single `README.md` in `.context/` saying "These files are NOT execution truth. See `plans/CADENCE-CURRENT-EXECUTION.md`." Existing banners are inline; a folder-level pointer is cleaner.

---

## F. Dormant code in `src/`

| Path | Class | Reason | Action |
|---|---|---|---|
| `src/components/JobQueuePopover.tsx` | **DELETE-AT-1.0** | Zero consumers (`rg "JobQueuePopover" src/` returns only the file itself). Pre-Activity (TaskCenter) architecture remnant. | Delete during R-9 selection consolidation. |
| `src/components/ScanProgressPill.tsx` | **DELETE-AT-1.0** | Zero consumers. | Delete with above. |
| `src/lib/cloudBackup.ts` | **DELETE-AT-1.0 (after cloud-canon decision)** | Zero imports in `src/` post C-13 (verified via `rg "from .*cloudBackup" src/`). Held alive pending the final cloud product call (Option A: delete; Option B: revive; Option C: gate behind flag). | Delete or gate. |

---

## G. Dormant code in `src-tauri/`

| Symbol | Path | Class | Action |
|---|---|---|---|
| `upload_file_to_url` | `lib.rs:3660` (registered `:6253`) | **GATE-OR-DELETE-AT-0.9.7** | Host-whitelist still includes `r2.cloudflarestorage.com`. Tighten or remove. |
| `prepare_cloud_backup` | `lib.rs:3651` (registered `:6252`) | **GATE-OR-DELETE-AT-0.9.7** | Same product decision as above. |
| `delete_temp_file` | `lib.rs:3702` | **SAFE-AS-IS** if cloud commands stay; otherwise delete. | Linked to `upload_file_to_url`. |
| `load_serato_autotags` re-export | `core/anlz.rs` | **DELETE-NOW (with confirmation)** | Orphan re-export; implementation was extracted. |
| `parse_pwav_to_waveform` | `core/anlz.rs` | **VERIFY** | Audit-flagged as possibly dormant. |

---

## H. Website / website-animated

| Path | Class | Reason |
|---|---|---|
| `website/` | **SEPARATE PRODUCT** | Active Next.js marketing site for cadencedj.com. Different release cycle. Maintain independently. **Copy alignment task at 0.9.7:** `website/src/app/pricing/page.tsx:47`, `website/src/lib/pricing.ts:54`, `website/src/lib/changelog.ts:67-75`, `website/src/lib/site-config.ts:149` need C-13 alignment ("local-first, mirrored to iCloud Drive when available"). |
| `website/src/app/api/backup/presign/route.ts:107-115` | **1.1 CLOUD BLOCKER** | Returns placeholder URLs if R2 is unconfigured. Fail closed before any cloud surface returns. |
| `website-animated/` | **DELETE-NOW (with confirmation)** | Empty directory; vestigial. |

---

## I. Top-level dirs not yet audited

| Path | Class | Note |
|---|---|---|
| `backend/` | **VERIFY** | Possibly Python API (cadencedj.com backend). Cross-product, not desktop. |
| `marketing/` | **SAFE-AS-IS** | Marketing assets. |
| `brand-kit/` | **SAFE-AS-IS** | Brand assets. |
| `docs/` | **VERIFY** | Audit content. |
| `dist/` | **GITIGNORED** | Build output. |
| `node_modules/` | **GITIGNORED** | Dependencies. |
| `src-tauri/target/` | **GITIGNORED** | Build output. |

---

## J. Memory / `~/.claude/projects/-Users-nadim/memory/session-*.md`

Per `CADENCE-CURRENT-EXECUTION.md:73`, these are NOT execution truth. They are reference-only hints. Future sessions should not read them as authoritative for code state.

**Recommendation:** the `MEMORY.md` index at `/Users/nadim/.claude/projects/-Users-nadim/memory/MEMORY.md` already orders these correctly with "Older: ... see archive/README.md." No action needed.

---

## K. Recommended cleanup PRs (after 0.9.7 ships, with user approval)

1. **PR `chore(plans): archive at 0.9.7 ship`** — move ARCHIVE-AT-0.9.7 items to `plans/archive/0.9.7-ship/`. Update `plans/archive/README.md`.
2. **PR `chore(plans): banner stale files`** — add stale-banner header to `plans/CADENCE-MASTER-STATUS.md`, `WHERE.md`, `PICKUP.md`. Update `.context/` README with redirect pointer.
3. **PR `chore(repo): drop dead components`** — delete `JobQueuePopover.tsx`, `ScanProgressPill.tsx`, `website-animated/`. Drop `gen_icons.py` (stale path) or update.
4. **PR `chore(rust): orphan re-exports`** — delete `load_serato_autotags` re-export in `anlz.rs`; verify `parse_pwav_to_waveform`.
5. **PR `chore(rust): cargo warnings sweep`** — bump objc dep or `#[allow(unexpected_cfgs)]`; remove unused `mut` at `credentials.rs:118`.

Each PR is independently small, reviewable, mergeable.

---

## L. What NOT to delete / archive

- `plans/CADENCE-CURRENT-EXECUTION.md` — load-bearing.
- `plans/CADENCE-OPERATING-STANDARD.md` — load-bearing.
- `plans/product-north-star.md` — load-bearing.
- `plans/audit-2026-04-25-pre-release/` — load-bearing through 1.0.
- `plans/audit-2026-04-25-full-a-z/` — supporting evidence; cross-link from this audit; keep.
- `tests/` directory — every test pins a contract.
- `.context/DECISIONS.md` — append-only history; never lose.
- `src/lib/cloudBackup.ts` until cloud-canon final decision is made.
