# Rewrite vs Patch — Per-Finding Decision

For each material finding from `02-ISSUE-REGISTER.md` and adjacent: **patch / bounded rewrite / hide / defer / replace**. Patch is acceptable only when the change is small, local, release-critical, doesn't deepen the monolith, and doesn't make a future split harder. Otherwise call the rewrite.

---

## Patch (0.9.7)

| Finding | Patch | Why patch is correct here |
|---|---|---|
| #3 Backups zero-library reports success | `BackupsPanel.tsx:267-272` add `if (count === 0) markNeedsReview / show empty state` | Local, ~15 lines, doesn't touch backend. |
| #4 Onboarding cloud copy stale | `Onboarding.tsx:932` 1-line copy edit | Trivial. |
| #5 AccountPanel cloud copy stale | `AccountPanel.tsx:949` 1-line copy edit | Trivial. |
| #6 `upload_file_to_url` R2 host-whitelist | `lib.rs:3671` drop `r2.cloudflarestorage.com` from whitelist; **conditionally** remove from `generate_handler!` if Option A is final | Surface tighten; single file. |
| #8 Activity reviewTarget + nav-item dot | `useTaskCenter.ts` + `AppShell.tsx` nav rendering | New small surface; doesn't worsen monolith. |
| #9 Sub-9px Score label | `HealthPanel.tsx:128` from 9 → 12 (+ adjacent `:95`) | Trivial; high-leverage. |
| #20 Cargo warnings | `core/credentials.rs:118` drop `mut`; bump objc dep | Trivial. |
| #24 Dev-only analytics gate | wrap fetches in `import.meta.env.DEV` | Trivial. |
| #28 Organize SourceChip in Both rows | `OrganizePanel.tsx` row template add `<SourceChip />` | Local; primitive exists. |
| #28 Conflict row height | `OrganizePanel.css` adjust `.org-conflict-row` height to 64-72px | Local CSS. |
| #30 Activity reviewTarget per drilldown context | `HealthPanel.tsx:1009` parameterize | Local. |
| #31 Stale dev-tool paths | `gen_icons.py`, `launch-cadence-dev.command` paths | Trivial. |

**Total patch surface for 0.9.7 should-fix:** ~12 small diffs, each <50 lines, none touching monoliths.

---

## Bounded rewrite (1.0)

| Finding | Bounded rewrite | Why patching is insufficient |
|---|---|---|
| #14 HealthPanel split (R-1) | 6 sub-panel extracts per `05-CODE-ARCHITECTURE-REVIEW.md` | 3,905 lines, 25 useState, 43 invokes. Patches stack on weak structure; future drilldown changes carry compounding regression risk. |
| #15 LibraryPanel split (R-2) | 6 sub-component extracts | Same pattern; coupling already produced row-key bug. |
| #16 lib.rs Utilities cluster (R-3) | Extract auth/window/cache to `core/*` modules | 6,957 lines; remaining clusters worth extracting are bounded (~200-300 lines each); leaving them in `lib.rs` slows every command-add. |
| #11 + #26 DangerConfirmModal full migration (R-8) | Migrate AccountPanel deactivate/unlink, BackupsPanel row-delete | Inline-confirm pattern proliferates if not consolidated; 1 caller via composition is symptomatic. |
| #23 Health Overview vs HealthPanel (R-7?) | Promote `health-next/LibraryHealth.tsx` to canonical Health Overview; remove duplication | Two sources of truth for "what's healthy" diverge over time. |
| #5/#12/#13 Native macOS craft pass | Bounded design rewrite of icon system, density, typography hierarchy | Patch approach (sweep colors / tweak fonts) doesn't earn the Apple-bar perception shift. Needs designer-level decisions. |

**Total bounded rewrite surface for 1.0:** R-1, R-2, R-3, R-7, R-8, design pass. Each a separate PR / set of PRs.

---

## Hide / gate (0.9.7)

| Finding | Hide/gate | Why |
|---|---|---|
| Cloud surface area beyond local-first iCloud (per C-13 final decision Option C, if chosen) | Hide `upload_file_to_url` and `prepare_cloud_backup` behind `import.meta.env.DEV` flag; remove from `generate_handler!` for shipping builds | If Option A (delete) is too aggressive for ergonomics but the surface shouldn't exist for end users, gating closes the seam without losing the code. |
| Practice Mode | Already in sidebar (`AppShell.tsx`); consider gating until 1.1 if 425-line panel doesn't reach release-quality | Skeleton panels in the sidebar fail the "every panel meaningful" rule. |
| Community Panel | Same consideration | 511 lines for a stub feature; either ship-quality or hide. |

---

## Defer (post-1.0)

| Finding | Defer | Why |
|---|---|---|
| R-4 cloud canon Option B (formalized dual destination) | 1.1 | High complexity, billing tie-in, encryption work; keep desktop iCloud-first for 0.9.7 + 1.0. |
| R-5 #14 count cache root cause | 1.1 if not surfaced as user-facing bug between now and then | Low-priority engineering debt. |
| R-6 Sync Conflicts atomicity | Likely DOWNGRADE per A2-1/A2-4 evidence | Re-verify; may not need rewrite. |
| Selection primitive consolidation (R-9) | 1.0 if R-2 lands; otherwise 1.1 | Adjacent to R-2; ride that PR. |
| Virtualized list primitive (R-10) | 1.1 | After R-1, R-2 land — pattern stabilizes, then extract. |

---

## Replace (rare; bigger than rewrite)

| Finding | Replace | Why |
|---|---|---|
| `JobQueuePopover` | Delete | Pre-Activity remnant; functionally replaced by TaskCenter. |
| `ScanProgressPill` | Delete | Same. |
| Generic Onboarding Steps 4-5 (track density, key format) | Replace with DJ-native steps | The current steps don't earn their place; replace > polish. |

---

## What stays as-is

- ExportPanel — gold standard. Don't touch the structure.
- FeedbackPanel — solid. Surface tweaks only.
- core/rb_conn.rs `with_transaction` — load-bearing; preserve.
- core/serato.rs `substitute_or_remove_otrk_blocks` — load-bearing; preserve.
- Activity / TaskCenter API — robust; build on it.
- Test harness — every test pins a contract. Add, don't refactor.

---

## How to size the 0.9.7 patch wave

If you want a single afternoon: do #4, #5 (cloud copy edits), #9 (Health legibility), #20 (cargo warnings), #31 (dev-tool paths). 30 minutes of work. Each independent commit.

If you want a clean RC cut: add #3 (backup empty state), #6 (R2 whitelist tighten), #8 (Activity dot/toast), #28 (Organize SourceChip + row height), #30 (Activity reviewTarget). ~1 day total. 7-8 small commits.

After that, the only true 0.9.7 blockers are A1 + 4.2 on a notarized binary.

---

## How to size the 1.0 rewrite wave

The four monolith splits (R-1, R-2, R-3, R-7) are the spine. Sequenced over 4-6 weeks, one PR per extract:

| Week | Lane | Output |
|---|---|---|
| 1 | R-1 prep + Quality Coach extract | `src/panels/health/QualityCoach.tsx` |
| 2 | R-1 Missing Tags + Missing Files extracts | + Sync Conflicts extract |
| 3 | R-1 Duplicates extract (largest) | HealthPanel down to ~1,500 lines |
| 4 | R-7 Health Overview canonicalization | `health-next/LibraryHealth.tsx` promoted |
| 5 | R-2 prep + LibraryTable extract | LibraryPanel down ~30% |
| 6 | R-2 Deck/Selection/Playlist/Stats extracts | LibraryPanel ~1,500 lines |
| 7 | R-3 lib.rs Auth + Cloud (or remove) extracts | `lib.rs` ~3,500-4,000 lines |
| 8 | R-8 DangerConfirmModal full migration + token sweep | hardcode count <50 |

Then: design pass, perf project, E2E harness, native craft polish. Per `11-ROADMAP-TO-1.0.md` — Phases D → I.
