# Subagent 6 — Test Coverage + Build Health

**Focus:** Engineering rigor at the beta gate. Test culture, TS/Rust build health, CI, lint, deps.
**Method:** Live command runs (tsc, vitest, cargo check/clippy/test, vite build, npm audit, cargo audit).

---

## TypeScript health: PASS

`npx tsc --noEmit` → exit 0, zero output. Clean.

---

## tsconfig strict settings (tsconfig.json)

```json
"strict": true,
"noUnusedLocals": true,
"noUnusedParameters": true,
"noFallthroughCasesInSwitch": true
```

**Strict mode ON.** `noImplicitAny`, `strictNullChecks`, `strictFunctionTypes`, `strictBindCallApply`, `strictPropertyInitialization`, `noImplicitThis`, `alwaysStrict`, `useUnknownInCatchVariables` — all inherited-on via `strict: true`. `noUncheckedIndexedAccess` is **NOT** enabled (array/object access still trusts presence — a known hole). No project references to a second strict step. Drift from "maximum-strict" is one setting: `noUncheckedIndexedAccess`.

---

## Frontend test inventory + untested surfaces

- **Tests in `src/`**: `find src -name '*.test.*'` → **0 files**.
- **Tests in `tests/`**: exactly one — `/Users/nadim/Projects/Cadence-Rust/tests/enrichment.test.ts` (10 tests).
- `vitest.config.ts` includes only `tests/**/*.test.ts` — src-colocated tests wouldn't even be picked up.
- Frontend source: **70 `.ts/.tsx` files**. Test-to-source ratio ≈ **1 : 70**.

**Untested critical surfaces (all of them)**: Sync, Health Panel (flagship), Library, Backups, TaskCenter, Commander, AppShell, auth/OAuth, cloud backup, Beatport provider gating, rekordbox/Serato writers, entitlements gating. The single existing test covers enrichment string utilities only.

---

## vitest run + coverage

```
Test Files  1 passed (1)
     Tests  10 passed (10)
  Duration  283ms
```

**Coverage tool not configured.** No `@vitest/coverage-v8` / `c8` / `istanbul` in `devDependencies`, no `test:coverage` script, no `coverage` block in `vitest.config.ts`. The "2% → 60%" claim in architecture debt has no measurement apparatus behind it — and "2%" is generous: a single utility-level test of 10 assertions against 70 source files + 35 Rust files is closer to **<1% meaningful coverage**.

---

## Rust cargo check + clippy: PASS with warnings

`cargo check` → exit 0, **13 warnings** (12× `unexpected cfg value: cargo-clippy` in `lib.rs` around lines 3307–6108 + 1× `variable does not need to be mutable` in `core/credentials.rs:118`). The 12 cfg warnings are in first-party code, NOT upstream objc — that claim in Cadence Desktop.md is wrong. They're likely guards around `#[cfg(cargo-clippy)]` that should be `#[cfg(clippy)]`.

`cargo clippy` → exit 0, **57 warnings** (30 auto-fixable). Highlights: manual `clamp` patterns in `bpm.rs`, `key_detect.rs`, `energy.rs`, `fingerprint.rs`, `set_builder.rs`; `map_or` simplifications in `waveform.rs` + `lib.rs`; regex-compiled-in-loop in `beatport.rs:33`; `Iterator::last` on DoubleEndedIterator in `usb_export.rs:60` and `lib.rs:3955`; identical `if` blocks at `lib.rs:3211`. No `-D warnings` gate — would fail if enabled.

---

## Rust test suite: 1 FAILING / 61 total

`find src-tauri -name '*.rs' | xargs grep -l '#[test]|#[cfg(test)]'` → **13 files** with tests.

`cargo test --lib`:

```
test result: FAILED. 60 passed; 1 failed; 0 ignored; finished in 19.92s
```

**Failing test**: `core::health_commands::tests::test_batch_relocate_rejects_nonexistent_paths` at `src/core/health_commands.rs:728` — `assert!(result.is_err())` trips because `batch_relocate_tracks_inner` no longer rejects nonexistent new paths. This is a **real regression** in Health (flagship surface) safety logic. For 35 Rust files and 6,465-line `lib.rs`, 61 tests is thin but non-zero.

---

## CI: CONFIRMED ABSENT

- `.github/workflows/` → **does not exist**.
- `.husky/` → **does not exist**.
- `package.json` scripts: no `pre-commit`, no `lint-staged`, no husky install hook. Nothing guards main.

---

## Lint + prettier + cargo fmt

- **ESLint**: no config anywhere (`.eslintrc*`, `eslint.config.*` all absent). No `eslint` package in deps. **Not configured.**
- **Prettier**: no `.prettierrc*`. Not configured.
- **cargo fmt --check**: exit 0 but prints **3 diffs** in `src-tauri/src/lib.rs` (lines 5824, 5831, 6437). Not formatted.

---

## vite build: PASS

Exit 0, 339ms. Bundle:
- `index-DexmPoQG.js` **814.27 kB** (gzip 217.27 kB) — over the 500 kB warning threshold.
- `index-CaQxSTFs.css` 351.76 kB (gzip 55.49 kB).
- Two bundled `.wav` assets (`allow-access` 1.58 MB + `splash-chime` 1.84 MB) — shipped inside `dist/assets/` not as streamable.
- `INEFFECTIVE_DYNAMIC_IMPORT` warning: `cloudBackup.ts` dynamically imports `@tauri-apps/api/core` that's already static-imported elsewhere — the dynamic split does nothing.

---

## Dependency advisories

- **npm audit**: `found 0 vulnerabilities` at moderate+ level.
- **npm outdated**: 6 packages 1 patch behind (react 19.2.4→5, vite 8.0.5→9, vitest 4.1.2→4, typescript 6.0.2→3, `@tauri-apps/plugin-deep-link` 2.4.7→8). No majors pending. Healthy.
- **cargo audit**: `cargo-audit` is **not installed** (`no such command: audit`). Rust CVE surface is unmeasured. Package.json's `audit:cargo` script would fail.

---

## Top 3 build/test risks for beta

1. **Health Panel regression is live and unchecked.** `test_batch_relocate_rejects_nonexistent_paths` failing means `batch_relocate_tracks_inner` currently accepts nonexistent destination paths for the flagship "fix library" flow. If a user clicks Relocate on a mis-pathed track, the safety guard is absent. This is the exact kind of trust violation CLAUDE.md forbids.
2. **Essentially zero frontend safety net.** One test file × 10 assertions vs 70 source files covering Sync / Health / Library / Backups / TaskCenter / Commander. Every regression on a React surface goes straight to the user. No CI, no pre-commit, no way to catch anything that `tsc` doesn't.
3. **Unmeasured Rust CVE surface.** `cargo-audit` not installed; `package.json` claims `npm run audit` covers both but the cargo half silently errors out. ~35 Rust files pulling rusqlite, reqwest, keyring, lofty, tauri 2.10 — all have had 2025 advisories in the ecosystem, none of which this repo would see.

---

## Honest beta-readiness verdict

**Would not pass a Google/Apple release gate on engineering rigor alone.** TS compiles clean and vite builds — that is roughly where rigor ends. No CI pipeline, no pre-commit, no lint tooling, no prettier, no coverage reporting, no cargo-audit, 1 passing Rust test regression on the flagship Health surface, a bundle double the warning threshold with 3+ MB of inline audio, and a "2%→60% coverage" claim that isn't even measured. The TS strict config and the 61-test Rust suite are the only positive rigor signals. For a beta targeting "premium DJ library operating system" where trust is explicitly non-negotiable (CLAUDE.md), shipping without resolving risks 1 and 3 would be irresponsible. Risk 2 is the longer-term trajectory problem — a test culture needs to exist before 1.0, not after.

**Evidence trail**: `package.json:17-22` (test/audit scripts), `tsconfig.json:18-21` (strict), `vitest.config.ts:10` (`tests/**/*.test.ts` only), `/Users/nadim/Projects/Cadence-Rust/tests/enrichment.test.ts` (sole test), `src-tauri/src/core/health_commands.rs:722-730` (failing test), `src-tauri/src/core/credentials.rs:118` (mut warning), `src-tauri/src/lib.rs:3307-6108` (cfg cargo-clippy warnings), vite output (`dist/assets/index-DexmPoQG.js 814.27 kB`).
