# Surface-by-Surface Review

For each surface: **state at HEAD · trust gaps · UX/copy issues · code concerns · classification**. Every claim cites file:line. Severity scale: **Critical / High / Medium / Low**. Classification: 0.9.7 blocker / 0.9.7 should-fix / 1.0 / post-1.0.

---

## 1. App Shell & Sidebar

**File:** `src/AppShell.tsx` (2,419 lines), `src/AppShell.css` (118+ lines).

**State:** functional, calm, but **mixed icon system** and **42 hardcoded hex colors** in nav arrays. Token system (`AppShell.css:22-118`) is well-designed but **bypassed in nav rendering** (lines 95-116 use unicode glyphs + inline hex `iconColor`). Topbar carries search + Insights + Cmd+K + health tray + LibraryCoherenceChip + ActivityCenter + NotificationBell — visually crowded; no priority hierarchy between *command* affordances and *status* signals.

**UX issues:**
- Mixed icon language — unicode glyphs (`◷`, `♫`, `⚡`, `⊞`) for nav, inline SVG for some admin items, custom symbols mixed with chips. Reads "polished web app," not "Apple-native DJ OS."
- LibraryCoherenceChip + Activity badge sit beside each other in the topbar (`AppShell.tsx:1877-1881`) with similar visual weight — different semantic levels (history-state vs. live-task-state) but undifferentiated.

**Code concerns:** R-3 split candidate (panel routing, sidebar tree, topbar, health-tray, hero suppression all live in one file).

**Classification:** Medium · 1.0 should-fix (icon-system standardization), 1.0 blocker (R-3 panel-router extraction).

---

## 2. Onboarding / First Launch

**File:** `src/Onboarding.tsx` (1,010 lines), `src/Onboarding.css`. 9 steps (`TOTAL_STEPS = 65`).

**State:** soft, generic. Background orbs are CSS radial-gradients with mouse parallax — clean rendering, **opacity 0.15-0.18** which can be nearly invisible on bright displays.

**Trust/copy issues:**
- **Line 932** (`Signing in unlocks cloud backup, richer metadata, and more.`) — **stale post-C-13** (Cloud surface removed; iCloud is automatic, doesn't need sign-in). Replace with: "Signing in unlocks richer metadata, sync, and more." **CONFIRMED at HEAD.**
- Steps 4–5 (track density, key-format preference) read as *generic UX onboarding*, not DJ workflow priming.
- Step 8 ("Ready") is a generic checkmark hero — not premium, not DJ-native.
- No DJ name or first-name welcome (Onboarding has account email but no `Welcome, {firstName}` thread).

**Code concerns:** inline-style heavy; many one-off hex literals despite `--accent-orange` etc. tokens existing.

**Classification:** Stale copy = 0.9.7 should-fix · Step 4-8 polish = 1.0 should-fix · Welcome animation = 1.0 should-fix.

---

## 3. Library Panel

**File:** `src/panels/LibraryPanel.tsx` (3,556 lines), `src/panels/LibraryPanel.css`.

**State:** virtualized table, deck loader, selection (cmd/shift/cmd+a), bulk actions, stats, modals — all in one file.

**Verified at HEAD:**
- Row keys: `key={libraryRowKey(t)}` (`LibraryPanel.tsx:2624` area). Tested in `tests/libraryRowKey.test.ts`. **Codex's "duplicate key errors at 19,385 tracks" claim is stale** — keys are now stable. Codex's terminal log of duplicate-key errors was likely captured before `ae3bc43`.
- Selection: cmd/shift/cmd+a all wired (`LibraryPanel.tsx:2630-2660`).

**UX issues:**
- Density still feels web-dashboard-y compared to Lexicon's tighter native feel (table headers, cell padding, divider opacity). See screenshot `runtime-library-mocked.png` from Codex.
- No quick-look glyph treatment for source chips in bulk actions; SourceChip primitive exists but is inconsistently sized between LibraryPanel and SyncPanel.
- "All Tracks" / "Recently Added" nav items aren't differentiated by *time horizon* — both feel similar to a new user.

**Code concerns:** R-2 split candidate. 25+ useState hooks, deck control, table virtualization, search, selection, bulk actions all coupled.

**Classification:** Density/iconography polish = 1.0 should-fix · R-2 = 1.0 blocker.

---

## 4. Health Panel — 6 drilldowns

**File:** `src/panels/HealthPanel.tsx` (3,905 lines), `src/health-next/LibraryHealth.tsx` (Health Overview).

**Concerns:** 25 `useState`, 43 `invoke<>`, 16 `addTask`, 6 drilldowns + Overview + Duplicates resolution. Single-file monolith.

**Specific UX/trust issues with file:line:**
- `HealthPanel.tsx:128` — `fontSize: 9` on Score label. Sub-9px is unreadable at 1× DPI; fails accessibility intent.
- `HealthPanel.tsx:95` — `fontSize: 10` on a secondary label.
- `HealthPanel.tsx:137-144` and `HealthPanel.tsx:1075-1080` — `RESULT_CARDS` config duplicated; both arrays carry separate hardcoded `color: "#ef4444"` etc.
- `HealthPanel.tsx:836-916` — Quality Coach `confirmReplaceTrack` is destructive (move to trash + DB write). No `lastApply` undo state (Duplicates flow has it). Inconsistent recovery affordance.
- `HealthPanel.tsx:286` — Safe-match auto-apply doesn't warn when confidence threshold shifted between scan and apply.
- `HealthPanel.tsx:1009` — `markNeedsReview` hardcodes `"health-metadata"` reviewTarget; if user navigates away, review-link routes to wrong drilldown.
- `HealthPanel.tsx:2725` — "Cadence cannot programmatically restore trashed files" appears AFTER attempt; should be a pre-check banner.
- `HealthPanel.tsx:2699-2721` — restore branching duplicates Serato/Rekordbox/Trash logic three times.
- `HealthPanel.tsx:2650` — auto-clean mode toggle (Conservative/Aggressive) doesn't explain *what differs* in copy.

**Hardcoded debt:** sub-12px text at lines 95 and 128; many inline-styled hex colors; localStorage key literals (`"cadence_prefs"`, `"cadence_last_dup_apply"`).

**Code concerns:** R-1 split candidate (HealthOverview / MissingFiles / Duplicates / QualityCoach / MissingTags / SyncConflicts / restore + task hooks).

**Classification:** Sub-9px label = 0.9.7 should-fix (legibility) · R-1 split = 1.0 blocker · Quality Coach undo gap = 1.0 should-fix · restore branching = 1.0 (R-7 unify).

---

## 5. Library Sync

**File:** `src/panels/SyncPanel.tsx` (676 lines), `src/lib/syncPreviewIdentity.ts`, `tests/syncPreviewIdentity.test.ts`, `tests/syncCoherence.test.ts`, `tests/syncConflicts.test.ts`.

**Verified at HEAD:**
- Execute path uses `syncExecutionFilePaths(preview, direction)` from `src/lib/syncPreviewIdentity.ts:45` (`SyncPanel.tsx:152`). **Codex's "execute sends `file_paths: []`" claim is REFUTED at HEAD.** Tests pin the contract.
- Preview row keys use `syncTrackPreviewKey(t, source)` (`SyncPanel.tsx:417`). Source-qualified, stable.
- Activity routing: `addTask("sync", …)`, progress events listened, terminal mapping in place (`SyncPanel.tsx:155-180`).

**Remaining trust questions (genuine):**
- No runtime evidence (in either Codex or this audit) of partial-failure end-to-end across all four directions: RB→Serato, Serato→RB, bidirectional, playlists-on/off. Backend partial-failure terminal mapping is wired but not E2E proven.
- Restore-from-backup copy is not on the Sync surface; users assume "Sync went wrong → I lose data," not "Sync went wrong → Backups has a snapshot from 30 seconds ago."

**UX issues:**
- "Never synced" topbar chip (LibraryCoherenceChip) doesn't clarify *what would happen if I sync now* — quick "preview before commit" affordance would build confidence.

**Classification:** Functional path is sound; unproven E2E partial-failure = 0.9.7 should-fix (add fixture-driven E2E + runtime evidence to release notes), not blocker. R-6 (atomicity rewrite) likely to downgrade per A2-1/A2-4.

---

## 6. Organize Files

**File:** `src/panels/OrganizePanel.tsx` (1,228 lines, **+150/−38 uncommitted**), `src/panels/OrganizePanel.css` (**+87 uncommitted**).

**State:** has uncommitted working-tree changes — needs a decision before any RC build (stash, finish, or revert).

**Verified at HEAD:**
- Pagination is source-aware in both modes (`OrganizePanel.tsx:535-545` `loadMoreRows`, both-mode `handleScan` at 555-580). **Codex's "pagination is source-blind" claim is STALE.**
- `organizeRowId` provides source-qualified row identity (`tests/organizeIdentity.test.ts` exists).
- Selection primitive: header checkbox state, `pruneSelectionToVisibleIds`, cmd+a (`OrganizePanel.tsx:475-510`).

**Remaining concerns (real at HEAD):**
- `handleScan` for both-mode runs **two sequential `consolidation_preview` invokes** (rb then sr) into the same backend cache; `loadMoreRows` then pages each source separately. **If the backend cache is single-slot**, the second `consolidation_preview` would overwrite rb's, and pagination would silently get sr-only rows for both. This needs Rust-side verification (`src-tauri/src/core/consolidation_commands.rs`). **If single-slot, this is a 0.9.7 blocker**; if cache is keyed by source, only an absorbed comment is needed.
- Conflict resolution keying — Codex claimed `track_id`-only; need to verify `conflictResolutionForRow(resolutions, m)` callsite and resolution map shape against HEAD. If still source-blind, 0.9.7 blocker.
- "Both mode" rows don't show a SourceChip in the table (Codex screenshot evidence + visual inspection).

**UX issues:**
- Conflict rows in fixed 52px virtual rows can clip when conflict copy is long (Codex evidence).
- Apply terminal-state proof remains incomplete (no runtime artifact for clean / partial / fail Activity terminal mapping).

**Classification:** Backend cache-keying = **needs verification before classifying**; if single-slot, 0.9.7 blocker. Conflict resolution keying = needs verification. Both-mode SourceChip = 0.9.7 should-fix. Fixed-row clipping = 0.9.7 should-fix. Uncommitted working-tree changes = decision before RC.

---

## 7. Backups

**File:** `src/panels/BackupsPanel.tsx` (487 lines).

**Verified at HEAD:**
- Local-first + iCloud mirror copy line at `BackupsPanel.tsx:251` — clean post-C-13.
- Cleanup routes through Activity with per-item failure surfacing (`131fd18`).
- `BackupsCleanupModal.tsx:69` composes `DangerConfirmModal` — the only DangerConfirmModal caller in product code.

**Trust gap (CONFIRMED):**
- **Zero-library backup mis-reports success.** `lib.rs:3596-3636` can return `count = 0` (no rekordbox or Serato library detected); `BackupsPanel.tsx:267-272` always `markCompleted` and toasts "Backup created" regardless of count. Treat `count === 0` as needs-review or friendly empty state with copy: "No rekordbox or Serato library found to back up."
- Backup row delete uses inline two-button confirm (`BackupsPanel.tsx:363-367, 456-465`), NOT DangerConfirmModal. Inconsistent with cleanup flow.

**Classification:** Zero-library mis-report = **0.9.7 should-fix** (small fix, high trust win). Inline-confirm vs DangerConfirmModal = 0.9.7 should-fix.

---

## 8. Account / Auth

**File:** `src/panels/AccountPanel.tsx` (1,005 lines).

**Verified at HEAD:**
- Sign-in surfaces present: email (line 515), Google (851-864), Apple (855). Provider unlink gated on `canUnlink && totalMethods > 1` (line 801) with password requirement.
- **Line 949** lists `"Cloud backups, devices, and sessions"` in the danger-zone delete scope — **stale post-C-13**. Replace with `"Linked devices and sessions"`.
- **No wrong-account intercept** found anywhere in the codebase. `cadence://oauth/` deep-links are handled in `StoresPanel.tsx:853-863` for Spotify/SoundCloud only. **A1 wrong-account scenario has no code path** — it's covered only by validation-on-notarized-binary.

**UX issues:**
- "Manage billing" CTA is `.ap-btn--ghost` (line 603) — easy to miss. Subscriptions/billing are revenue surfaces; promote visually.
- Provider link/unlink copy is functional but lacks DJ context.

**Classification:** Stale "Cloud backups" copy = 0.9.7 should-fix · A1 wrong-account intercept = 0.9.7 blocker (release validation on notarized RC) · billing CTA promotion = 1.0 should-fix.

---

## 9. Export

**File:** `src/panels/ExportPanel.tsx` (475 lines).

**State:** **gold standard surface in this audit.** Pre-export trust band (`ExportPanel.tsx:406-430`), destination-first picker, drive identity in done hero + progress bar + trust band, partial-failure mapped to `markNeedsReview` (line 199), error expander with truncation (line 267-271), three "Reveal in Finder" instances (282, 330, 333), USB validation rejecting `/`, `/Users`, `/System*` (lines 34-40).

**Minor UX:**
- "Test before live use" footnote could be elevated to a checkbox the user explicitly acknowledges before export — gives a moment of pre-flight discipline.

**Classification:** No 0.9.7 work. 1.0 should-fix: optional pre-flight ack checkbox.

---

## 10. Feedback

**File:** `src/panels/FeedbackPanel.tsx` (357 lines).

**State:** contextual form with 4 categories × per-category schema, screenshot compression (1920px max, 10MB raw), 2KB serialized cap, signed-in-only submit (line 231), retry on non-auth errors. **Solid.**

**Minor UX:** Signed-out red warning ("Sign in from sidebar to send.") could include a one-click sign-in button instead of telling the user where to look.

**Classification:** 1.0 should-fix only.

---

## 11. Stores / Music Stores

**File:** `src/panels/StoresPanel.tsx` (1,288 lines — second-largest panel).

**State:** OAuth deep-link handling for Spotify/SoundCloud (`StoresPanel.tsx:853-863`). Genuine functional surface, but **1,288 lines** for a "Music Stores" beta is heavy. Concern density per line is moderate; not as monolithic as HealthPanel/LibraryPanel but candidate for an extracted "store provider" abstraction at 1.0.

**Classification:** 1.0 should-fix architecture (provider abstraction).

---

## 12. Prep / Set Builder, Practice, Insights, Community, Settings

**Files:** `PrepPanel.tsx` (554), `PracticePanel.tsx` (425), `InsightsPanel.tsx`, `CommunityPanel.tsx` (511), `SettingsPanel.tsx` (463).

**State (read targeted):** present; not deeply audited in this pass for code-detail (lower release-risk than the trust-critical surfaces). UX-level: each one needs to feel meaningfully different from the others (currently all use the same chrome). Community and Insights especially feel like web-dashboard variants of the Library table.

**Classification:** 1.0 product-design pass.

---

## 13. Activity / Task Center

**Files:** `src/lib/useTaskCenter.ts` (~146 lines), `src/components/TaskCenter.tsx`.

**State:** robust API (`addTask` / `updateTask` / `markCompleted` / `markNeedsReview` / `markFailed` / `markCancelled`), 14 task types, localStorage persistence with 7-day auto-purge, virtualization at 20-task threshold, Tauri progress events listened.

**Visibility gap:** `markNeedsReview` requires a `reviewTarget` (ActiveView) and `reviewAction` label. **No post-completion toast or nav-item badge** when review tasks complete — if the Activity drawer is collapsed, review work goes unnoticed.

**Classification:** 0.9.7 should-fix — add a small post-completion toast or sidebar nav-item badge for needs-review tasks. High trust win, small surface.

---

## 14. Diagnostics / Debug Bundle

**File:** `src/components/ErrorBoundary.tsx`. No `Export Diagnostics` flow.

**Gap:** beta users under pre-gig pressure cannot copy/paste actionable diagnostics. Console errors require manual DevTools work; Activity history isn't exportable; OS/version/library counts/recent errors aren't bundled.

**Classification:** **0.9.7 should-fix** — add `Settings → Export Diagnostics` that writes a redacted JSON file to `~/Music/Cadence/diagnostics/<timestamp>.json` with: app version, OS, library counts, last 50 task records, last 20 console errors, build SHA. High leverage for beta feedback loop.

---

## 15. Rust Core (write-integrity, IPC contracts)

**Files:** `src-tauri/src/lib.rs` (6,957 lines), `src-tauri/src/core/*.rs` (22 modules).

**Strengths:**
- 105 `#[command]` functions registered in `generate_handler!` (`lib.rs:6140-6252`); domain-extracted across 22 modules.
- `core/rb_conn.rs:43` `with_transaction` — atomicity guaranteed; busy_timeout 3000ms; explicit rollback.
- `core/serato.rs:402` `substitute_or_remove_otrk_blocks` — 5 unit tests, dup-cleanup playlist preservation contract.
- Path validation: both removal IPCs (`remove_serato_track_refs`, `remove_rekordbox_track_refs`) check `is_empty` and normalize via `normalize_path`.
- `delete_temp_file` (`backup_commands.rs:140`) canonicalizes against `$HOME/Music/Cadence/.cloud-tmp` prefix; rejects escapes.
- `upload_file_to_url` (`lib.rs:3660`): HTTPS-only, credential-stripped, 500 MB cap, host-whitelist.

**Concerns:**
- `upload_file_to_url` host-whitelist still includes `r2.cloudflarestorage.com` (`lib.rs:3671`). Post-C-13 the desktop UI doesn't call it, but the command is registered (`generate_handler!` line 6253) and reachable. **Tighten or remove for 0.9.7** depending on cloud-canon final decision.
- 14 `cargo check --lib` warnings: 12 are objc FFI macro `cargo-clippy` cfg drift; 1 unused `mut` (`core/credentials.rs:118`); 1 misc.
- `lib.rs` still 6,957 lines despite extraction — Utilities cluster (window/cache/tray, ~16 commands) is the remaining R-3 split.
- One orphan re-export: `load_serato_autotags` in `anlz.rs` is no longer the implementation site (extracted to `core::anlz`).

**Classification:** R2 host-whitelist tighten = 0.9.7 should-fix · 1 unused mut + 1 orphan re-export = 0.9.7 trivial cleanup · R-3 utilities split + warning sweep = 1.0 should-fix · write-integrity = ship-quality, no concerns.

---

## 16. Build / Performance

**State:** `npm run build` produces `index-*.js 889 kB`, `index-*.css 419 kB`, plus `~1.58 MB` and `~1.84 MB` wav assets. Single chunk, no panel-level code splitting. No Lighthouse / cold-start measurement on a 40k-track library.

**Classification:** 1.0 perf project (panel code-splitting, lazy wav, Splash interaction; measure cold-start on 40k tracks).

---

## 17. Tests / QA Harness

**State:** 15 Vitest files / 190 tests at HEAD. No root Playwright/E2E config, no root ESLint/Prettier/CI gate. Helper-heavy unit tests pin contracts for libraryRowKey, organizeIdentity, syncPreviewIdentity, dangerConfirmModal, backupsCleanup, etc.

**Gaps:**
- No fixture/seeded DJ library for runtime/UI E2E.
- No headless Chrome harness via Playwright on the desktop product.
- No CI matrix.

**Classification:** 0.9.7 should-fix (add the documented runtime harness from `07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md`); 1.0 blocker (root Playwright + fixtures + CI matrix).
