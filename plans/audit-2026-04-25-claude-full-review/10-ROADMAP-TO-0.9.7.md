# Roadmap to 0.9.7

The cut-list. **0.9.7 = last beta.** The cleaner this list is, the faster the notarized RC build can validate A1 / 4.2 and ship.

---

## True release-mechanic blockers (2)

These cannot be fixed in code alone — they require a notarized binary (5+ day cycle).

| # | Item | Action | Owner |
|---|---|---|---|
| A1 | Wrong-account `cadence://` mismatch retest | Cut notarized RC. Trigger mismatch with two accounts. Capture screenshots + logs. **No code path** intercepts mismatch today; release validation is the only proof. | Nadim + binary cut |
| 4.2 | Three-method auth retest | Same notarized RC. Capture all three (email · Apple · Google) flows. | Nadim + binary cut |

**Escape valves:** (a) cut notarized beta build today; (b) Tauri integration-test deep-link harness (S-8 8.7) — both reduce dependence on the long binary cycle.

---

## 0.9.7 should-fix (12 items, ~1.5 working days total if batched)

Each is independently committable. Recommended order by leverage.

### Trust / copy (~30 min total)

| # | Item | File:line | Patch shape |
|---|---|---|---|
| 1 | Backup empty state on `count === 0` | `BackupsPanel.tsx:267-272` + `lib.rs:3596-3636` understanding | If `count === 0`: show empty state, `markNeedsReview` with copy "No rekordbox or Serato library found to back up." |
| 2 | Onboarding cloud copy | `Onboarding.tsx:932` | "Signing in unlocks richer metadata, sync, and more." (drop "cloud backup") |
| 3 | AccountPanel cloud copy | `AccountPanel.tsx:949` | "Linked devices and sessions" (drop "Cloud backups") |
| 4 | Website pricing/changelog/site-config copy | `website/src/app/pricing/page.tsx:47`, `lib/pricing.ts:54`, `lib/changelog.ts:67-75`, `lib/site-config.ts:149` | "Local backups, mirrored to iCloud Drive when available" — remove cloud-toggle/migrate/location-badge claims |

### Surface tightening (~1 hour)

| # | Item | File:line | Patch shape |
|---|---|---|---|
| 5 | `upload_file_to_url` R2 whitelist | `lib.rs:3671` | Drop `r2.cloudflarestorage.com`. **Conditional**: if Option A (iCloud-only) is the cloud-canon final call, also remove from `generate_handler!` (`lib.rs:6253`) and delete `prepare_cloud_backup` registration (`lib.rs:6252`). |
| 6 | Cargo warnings | `core/credentials.rs:118` | Drop `mut`. Bump `objc` dep or `#[allow(unexpected_cfgs)]` for the macro cluster. |

### UX visibility (~3 hours)

| # | Item | File:line | Patch shape |
|---|---|---|---|
| 7 | Activity nav-item dot + toast on `markNeedsReview` | `useTaskCenter.ts` + `AppShell.tsx` nav rendering | Add `needsReviewByPanel` derived count; render 6px dot on relevant nav item; one-time toast. |
| 8 | Activity reviewTarget per drilldown context | `HealthPanel.tsx:1009` | Replace hardcoded `"health-metadata"` with derived target. |
| 9 | Health Score legibility | `HealthPanel.tsx:128, :95` | 9 → 12, 10 → 12. |

### Organize cleanup (~3 hours)

| # | Item | File:line | Patch shape |
|---|---|---|---|
| 10 | Both-mode SourceChip in row template | `OrganizePanel.tsx` row template | Add existing `<SourceChip source={r.source} />` element. |
| 11 | Conflict row height | `OrganizePanel.css` `.org-conflict-row` | 52 → 64-72px or wrap conflict copy. |
| 12 | Decide on uncommitted `OrganizePanel.tsx` (+150/−38) and `.css` (+87) | working tree | Stash if exploratory. Finish + commit if release-bound. Revert if rejected. **Required before RC cut.** |

### Diagnostics (~1 day)

| # | Item | Where | Shape |
|---|---|---|---|
| 13 | `Settings → Export Diagnostics` | New `src/components/ExportDiagnostics.tsx` + new `Settings → Export` button | JSON with: app version, OS, library counts, last 50 task records, last 20 console errors, build SHA. Save to `~/Music/Cadence/diagnostics/<timestamp>.json` + offer "Reveal in Finder". |

### Dev hygiene (~1 hour)

| # | Item | Where | Shape |
|---|---|---|---|
| 14 | Dev-only analytics gate | wherever `cadencedj.com/api/analytics/event` and `/api/version.json` are called | Wrap in `import.meta.env.PROD` check. |
| 15 | Stale dev-tool paths | `gen_icons.py`, `launch-cadence-dev.command` | Update to current repo path or archive. |

### Plans hygiene (~1 hour)

| # | Item | Action |
|---|---|---|
| 16 | Stale-mark `PICKUP.md`, `WHERE.md`, `.context/*` | Add banner-stamps; create `.context/README.md` redirect |
| 17 | Archive folder prep at 0.9.7 ship | Create `plans/archive/0.9.7-ship/` (don't move yet — at ship time) |

---

## NOT 0.9.7 blockers (Codex's stale claims)

These were "Critical / 0.9.7 blocker" in `audit-2026-04-25-full-a-z/01-ISSUE-REGISTER.md` but **are stale at HEAD `9a25487`**:

| Codex claim | Status | Evidence |
|---|---|---|
| Sync execute sends `file_paths: []` | **REFUTED.** Sync uses `syncExecutionFilePaths(preview, direction)` with tests pinning the contract. | `SyncPanel.tsx:152`; `tests/syncPreviewIdentity.test.ts`; `src/lib/syncPreviewIdentity.ts:45`. |
| Sync preview rows use index keys | **REFUTED.** Preview uses `syncTrackPreviewKey(t, source)`. | `SyncPanel.tsx:417`. |
| Library row keys use `t.seed ?? i` | **REFUTED.** Uses `libraryRowKey(t)` with test cover. | `LibraryPanel.tsx:2624` area; `src/lib/libraryRowKey.ts:20`; `tests/libraryRowKey.test.ts`. |
| Organize Both-mode is structurally unsafe; backend cache holds one source at a time | **REFUTED.** `CONSOLIDATION_CACHE` is per-source HashMap; `cache.get(&source)` keying. | `lib.rs:5395-5400, 5412`. |
| Organize pagination is source-blind | **REFUTED.** `loadMoreRows` and `handleScan` both pass `source: "rekordbox"`/`"serato"` explicitly. | `OrganizePanel.tsx:535-580`. |
| Organize conflict resolution keyed only by `track_id` | **REFUTED at HEAD.** Resolutions keyed by `organizeRowId(row)` (source-qualified). | `OrganizePanel.tsx:403, 412, 461, 480, 499`; `src/lib/organizeIdentity.ts:10`. |
| React duplicate-key errors at 19,385 tracks | **LIKELY OBSOLETE** post-`ae3bc43`. Re-verify in real-Tauri RC run. | Same as row-keys row above. |

**Implication:** the 0.9.7 work list is much shorter than Codex's audit suggests. The above 12 should-fix items + A1 + 4.2 are the entirety of the 0.9.7 path.

---

## RC cut sequence

1. **Decide cloud-canon final** (Option A iCloud-only / Option B formalize dual / Option C hide until 1.1). This decision unlocks #5 above and #6 cleanup. **Default if no override:** Option A (delete R2 host, gate `upload_file_to_url`) — closes seam, ships fastest.
2. **Decide Organize uncommitted work** (#12). Cannot RC with dirty working tree.
3. **Land 12 should-fix patches.** Recommended order: trust/copy (1-4) → cargo (6) → R2 (5) → Activity (7-9) → Organize (10-11) → Diagnostics (13) → Dev hygiene (14-15) → Plans (16-17).
4. **Run validation gates:** `tsc --noEmit`, `vitest run`, `cargo check --lib`, `cargo test --lib`, `npm run build`. All green at HEAD; no regression expected.
5. **Capture mocked-runtime baseline** via `07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md` (proposal — implement first PR if running for the first time). Compare to Codex's existing baselines in `plans/audit-2026-04-25-full-a-z/runtime-*.png`.
6. **Cut notarized RC build.**
7. **Run A1 + 4.2 retest manually.** Capture screenshots + logs.
8. **If clean:** ship 0.9.7 as last beta.

**Realistic timeline:** 2-3 working days of Cadence engineering + 5+ days for notarized binary + retest cycle = 7-10 calendar days from decisions made → 0.9.7 shipped.

---

## What's NOT in this roadmap

- R-1 / R-2 / R-3 monolith splits — all 1.0.
- Design pass / icon system / native craft — all 1.0.
- E2E harness — 0.9.7 should-fix is the *runtime protocol document* (`07-...`); harness implementation is 1.0.
- Cloud canon Option B / dual destination / R-4 — 1.1.
- Quality Coach undo, "What changed" drawer, Pre-Sync trust band — all 1.0.

---

## Questions blocking the cut

See `12-OPEN-QUESTIONS-FOR-NADIM.md`. The two blocking ones:

1. **Cloud canon final decision (Option A / B / C).** Must land before #5 patch.
2. **OrganizePanel uncommitted disposition.** Must land before RC.

Everything else has a default and can proceed without override.
