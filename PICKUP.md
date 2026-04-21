# Cadence — Session Pickup

## Current State

S-4 P1 pre-beta polish shipped as `b37c041`. All 4 closeable S-4 items done;
4.1 + 4.2 remain BLK on user. Canon cleaned this session: stale paths corrected
(`Cadence-Rust`/`Cadence/DJ` → `cadence/dj`), self-invalidating HEAD tracking
removed, release gate expanded with `src/changelog.ts` prerequisite and explicit
version-bump location list. Verification suite confirmed passing at `27232b6`:
tsc silent · cargo test 61/0 · npm test 10/10 · cargo check 0 new warnings.

## Repo

- Branch: `main` · local commits not pushed — run `git status` before release (do NOT push without user confirmation)
- Uncommitted: none
- Untracked: `plans/audit-2026-04-21-beta-readiness/`, `.claude/rules/`
- Version 0.9.6 (no bump; 0.9.7 gated on 4.1 + 4.2 resolution)

## Truth

| Item | State |
|------|-------|
| S-0 trust-invariant repair | done (`2d2ebb8`) |
| S-1 Sync wedge polish + blocker clear | done (`906535d`) |
| S-2 Activity Handoff Visibility | done (`46ace2c`) |
| S-3 P0 trust-seam closure | done (`9e09961`) |
| S-4 P1 pre-beta polish | **done (`b37c041`) — 4/4 closeable; 2 BLK** |
| Activity invariant | complete |
| Cross-ecosystem atomicity | Serato-first + per-path-gated RB |

## Remaining Blockers (user-gated)

- **4.1 Cloud direction** — `src/lib/cloudBackup.ts` talks to cadencedj.com/r2; canon says iCloud. Three candidate resolutions in `.context/DECISIONS.md:69–77`. User picks A, B, or C before 0.9.7.
- **4.2 Auth retest** — 3-method (email+pw, Apple, Google) on signed+notarized binary. Blocked: credentials + Turnstile + Tauri no-computer-use.

## Release Gate Status

- [x] S-2 · S-3 · S-4 closeable items
- [ ] 4.1 cloud direction (user decision — see DECISIONS.md candidates A/B/C)
- [ ] 4.2 auth retest (3 browser screenshots)
- [ ] 0.9.7 changelog entry in `src/changelog.ts`
- [ ] version bump 0.9.6 → 0.9.7: `VERSION` · `package.json` · `Cargo.toml` · `tauri.conf.json` · `changelog.ts` · `TRUTH.md`
- [ ] universal build + notarize + Vercel Blob + GitHub Release

## Resume

```
cd /Users/nadim/Projects/cadence/dj
cat plans/SPRINT-BACKLOG.md
```
