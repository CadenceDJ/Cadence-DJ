# Cadence — Session Pickup

> **NOT EXECUTION TRUTH.** Canonical execution lives in `plans/CADENCE-CURRENT-EXECUTION.md` and repo HEAD. This file is a session-resume hint only.

**Resume keyword:** `cadence-0.9.8-shipped-2026-05-02`
**Authoritative for execution:** `plans/CADENCE-CURRENT-EXECUTION.md` + repo HEAD `53d4d79`.
**Read first after restart:** `plans/CADENCE-CURRENT-EXECUTION.md` and the native handoff brief at `Projects/cadence/cadence-native/docs/history/handoff/0.9.7-tauri-feature-vision-handoff.md`.

## Current State

Cadence **0.9.8 is live** as of 2026-05-02. Patch release on top of 0.9.7 fixing two user-reported bugs and four IPC hangs. The signed/notarized/stapled universal DMG is at `https://foyuc0p7qi2dj5po.public.blob.vercel-storage.com/Cadence_0.9.8_universal.dmg` (22.6 MB, Gatekeeper "accepted, Notarized Developer ID", Apple submission `7ec52a79-5ad6-4b43-b5cc-1131709c96d1`). The website's auto-version-aware reader (shipped in 0.9.7) flipped `cadencedj.com/api/version.json` to `0.9.8` and `/api/download` to redirect to the new DMG within 5 minutes — no website redeploy required.

**What 0.9.8 fixes:**
- **Serato missing-files undercount.** Pre-fix Cadence parsed only `database V2`, missing the ~1,400 crate-only orphans Serato itself surfaces as missing (tracks referenced by `.crate` files but absent from main DB). New `core::serato::collect_crate_track_paths` walks every `Subcrates/*.crate`, dedupes against main DB, and feeds crate-only paths through the existing missing-files check. Verified on the author's 15,328-track / 446-crate library: missing files went from 11 → ~1,445.
- **TCC permission cascade.** Pre-fix, `scan_for_file` tripped a fresh OS dialog for each protected location (Music/Downloads/Desktop/Removable Volumes) mid-Locate. New `core::permissions::prime_filesystem_access` Tauri command surfaces all four dialogs in one batch via sentinel `read_dir` calls, primed during a new "Grant Folder Access" onboarding step (step 8, before the final summary card) and an in-app modal gate on first Locate per session. Custom NS*UsageDescription strings in `src-tauri/Info.plist` give the dialogs Cadence-authored copy instead of generic system text. `sessionStorage.cadence_fs_primed` tracks grant state per launch.
- **Reconnect button hung the whole UI.** `batch_relocate_tracks` was a synchronous Tauri command running on the IPC main loop — a 1,400-track relocate stalled the entire event loop until completion. Wrapped in `tokio::task::spawn_blocking`. Same treatment for `undo_last_relocate`, `batch_write_tags`, `remove_serato_track_refs`, `remove_rekordbox_track_refs` (all heavy batch-write paths with the same hang risk).
- **Multi-DB Serato (latent).** New `core::serato::SeratoDb { db_path, volume_root }` value type + `discover_serato_databases` walks `/Volumes/*/_Serato_/database V2`. `parse_serato_main_db` migrated from `&str` to `&SeratoDb` (10 call sites updated). `decode_pfil_path(raw, volume_root)` resolves paths correctly per drive. The author has no external `_Serato_` libraries today; this is defensive infrastructure for users who do.
- **Perf: single-pass UTF-16BE decode.** `decode_utf16be` previously allocated `Vec<u16>` + a trim-clone per call (fired 80,000+ times during a cold reparse). Replaced with a single-pass byte walker that pushes chars directly into the output. ~2× speedup on `parse_serato_main_db` (287ms → 144ms debug); release-build factor will narrow absolute numbers.

The DMG took 4m 18s to compile (universal: ARM64 + x86_64), Developer-ID signed inline by Tauri, then `xcrun notarytool submit --keychain-profile cadence` (~6 min round-trip) → `Accepted` → `xcrun stapler staple` → Gatekeeper validate. Uploaded via Vercel Blob HTTP API using `cadence_builds_READ_WRITE_TOKEN` from `Projects/Cadence/Website/Live/.env.local` (the production token; the unrelated `BLOB_READ_WRITE_TOKEN` in `.env.production` points at a different store and produced a stray `vyhzvgvdphnpcxnz` upload that can be deleted).

## Repo

- Branch: `main` · HEAD `53d4d79` · pushed to `origin/main` · tag `v0.9.8` pushed
- Worktree `DJ-missing-file-fix` removed (9.3 GB freed); branch deleted
- Working tree (intentional uncommitted, do NOT touch — pre-existing from prior sessions):
  - ` M PICKUP.md` (this file's prior 0.9.7 contents — replaced by current state on this commit)
  - ` D website-animated` (submodule churn)
  - `?? .claude/rules/` `?? .codex/` `?? AGENTS.md` (pre-existing)
  - `?? plans/audit-2026-04-25-*.zip` (pre-existing)
- Version: `0.9.8` across all four version files (`VERSION`, `package.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`)
- Gates green: `cargo test --lib` 114/114 · `cargo clippy --lib` stable at the pre-existing 60 errors (no new ones added) · `tsc --noEmit` clean · `vitest run` 216/216

## Commits This Session (DJ repo)

The 0.9.8 work shipped as a 14-commit feature branch merged with `--no-ff`. Merge commit: `53d4d79`.

| SHA | Summary |
|-----|---------|
| `53d4d79` | Merge feat/missing-file-permissions-and-serato-multidb (0.9.8) |
| `8c59f17` | chore(version): 0.9.7 → 0.9.8 |
| `89ec19c` | fix(ipc): push heavy batch commands off the IPC thread |
| `705383b` | fix(health): analyze_libraries surfaces crate-only missing tracks |
| `ec5bddc` | perf(serato): single-pass UTF-16BE decode, skip stat for missing crate refs |
| `7b2f42e` | feat(health): surface crate-referenced missing tracks in Serato scan |
| `a938cb1` | fix(permissions): polish — Macintosh HD skip, panic visibility, honest copy |
| `0f3845e` | feat(health): pre-Locate gate primes filesystem access on first use |
| `55f0e57` | feat(onboarding): add Grant Access step before final summary card |
| `7e3e8c8` | feat(ui): PermissionPrimer component for TCC priming |
| `b90ab5a` | feat(macos): custom TCC usage descriptions for music folder access |
| `5cf76ff` | feat(permissions): prime_filesystem_access primes TCC dialogs in one batch |
| `a5723be` | feat(health): collect_all_health_tracks scans every connected Serato library |
| `ec074e5` | feat(serato): discover_serato_databases auto-finds external drive libraries |
| `9b9325f` | refactor(serato): parse_serato_main_db takes &SeratoDb with volume root |
| `8293398` | feat(serato): add SeratoDb + decode_pfil_path helper |
| `6192221` | docs(plan): missing-file scan + Serato multi-database implementation plan |
| `2ff9c8a` | docs(spec): missing-file scan permissions + Serato multi-database |

## Distribution Artifacts

- DMG: `https://foyuc0p7qi2dj5po.public.blob.vercel-storage.com/Cadence_0.9.8_universal.dmg` (22.6 MB, signed + notarized + stapled, Gatekeeper "accepted, Notarized Developer ID")
- `/api/version.json` returns `0.9.8`
- `/api/download` redirects to the new DMG (HTTP 302 verified)
- In-app updater on existing 0.9.x installs will prompt on next check via `cadencedj.com/api/version.json`
- Prior 0.9.7 DMG still resident at `Cadence_0.9.7_universal.dmg` for reference; can be deleted manually if desired
- Stray dev-store upload at `https://vyhzvgvdphnpcxnz.public.blob.vercel-storage.com/Cadence_0.9.8_universal.dmg` (used wrong token first; harmless but can be deleted)

## Spec + Plan

- Spec: `docs/superpowers/specs/2026-05-02-missing-file-scan-and-serato-multi-db-design.md` (commit `2ff9c8a`)
- Plan: `docs/superpowers/plans/2026-05-02-missing-file-scan-and-serato-multi-db.md` (commit `6192221`)

The plan was executed via the Subagent-Driven Development workflow. One mid-execution scope expansion: Task 11 (crate-ref scan) only updated `collect_all_health_tracks` (drilldown path); the missing-files COUNT comes from a separate `analyze_libraries` function which also needed the same fix. Caught during smoke test, fixed in `705383b`. Worth noting for similar future patches — counts and drilldowns can have parallel implementations.

## Auth State (set this session, persists)

- `gh auth` active: `CadenceDJ` (was `nadimukani`; switched to push to the `CadenceDJ` GitHub org). Switch back with `gh auth switch -u nadimukani` for non-Cadence work.
- `vercel` active scope: `nadim-projects` / `naduka` (correct for Cadence).

## Next Best Step

Native rebuild (cadence-native) is the active product surface; Tauri 0.9.8 is now feature-frozen for real (0.9.7 was previously declared "last beta" — 0.9.8 is the final patch). Drop `Projects/cadence/cadence-native/docs/history/handoff/0.9.7-tauri-feature-vision-handoff.md` into the next cadence-native session's context to ground the design discipline. T-bg (background-app mode + macOS notifications + launch-on-login) is **deferred**, sequenced after T2 RelinkMissingFile per memory `feature-cadence-native-bg-mode.md`.

## Open Blockers

- None for 0.9.8. Release fully shipped, tagged, and live.
- For native: T-bg sequenced after T2; no current cross-repo blocker.

## How to Resume

```
Cadence DJ.
Read plans/CADENCE-CURRENT-EXECUTION.md.
0.9.8 shipped 2026-05-02; native rebuild is the focus.
```
