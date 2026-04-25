# Roadmap To 1.0

## 1.0 Blockers

1. Split `LibraryPanel`.
2. Split `HealthPanel`.
3. Split/rewrite Library Sync around explicit preview sessions, source-qualified affected items, partial-failure contracts, and trustworthy done states.
4. Split/rewrite Organize Files around source-scoped preview sessions, source-qualified row/conflict ids, safe pagination, rollback/backup language, and deterministic apply contracts.
5. Decompose `src-tauri/src/lib.rs`.
6. Add typed Tauri API facade.
7. Add root E2E/fixture QA for desktop-critical flows.
8. Add CI gates for TypeScript, Vitest, Rust check/test, build, audit.
9. Add performance trace for 40k-track cold start and core table interaction.
10. Code split large frontend bundle and lazy-load heavy panels/assets.
11. Resolve cross-ecosystem atomicity contracts.
12. Add beta/user diagnostics bundle.
13. Token/icon/destructive-confirm design-system sweep.
14. Complete a native macOS product-design pass that makes core workflows feel premium, obvious, DJ-native, and internally consistent.
15. Decide and validate light theme, or hide it.

## 1.0 Should-Fix

- Clear Rust warning debt.
- Delete dead primitives.
- Rename `health-next` to active Health overview module.
- Consolidate source chips and row badges.
- Improve first-launch personalization.
- Make feedback banner less intrusive after first exposure.
- Add explicit privacy copy around diagnostics/crash reporting.
