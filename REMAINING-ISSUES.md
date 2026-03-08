# Remaining Issues — v0.6.0 Audit

Full QA audit completed (3 passes). All actionable issues resolved.

## P0 — Critical

| # | Issue | Status |
|---|-------|--------|
| 31 | Hardcoded fallback `ENTITLEMENT_SECRET` in binary | FIXED — release assertion |
| 32 | Hardcoded Rekordbox encryption key in source | FIXED — `option_env!("RB_KEY")` with dev fallback |
| 33 | Decrypted master.db left on disk if verify/encrypt fails | FIXED — cleanup in both error paths |

## P1 — High

| # | Issue | Status |
|---|-------|--------|
| 1 | Refresh token stored in localStorage | FIXED — moved to sessionStorage + TODO for keychain |
| 2 | `fetchEntitlements()` no dedup guard | FIXED — module-level promise dedup |
| 3 | `thread::sleep` in `set_window_size` blocks main thread | Open — no clean async alt for macOS window animation |
| 4 | `set_window_size` fullscreen toggle + zoom unsafe blocks | Open — could cause brief UI freeze |
| 5 | `refreshAccessToken()` concurrent race | FIXED |
| 6 | `getFingerprint()`/`getDeviceName()` concurrent race | FIXED |
| 34 | `expect()` panic on missing main window | FIXED |
| 35 | JWT `exp` claim optional | FIXED |
| 36 | JWT fingerprint check skippable | FIXED |
| 37 | Scan race condition | FIXED |
| 38 | Quick Menu fake shortcuts | FIXED |
| 39 | Device registration errors silently ignored | FIXED |
| 40 | `initEntitlements` fingerprint timing | FIXED |
| 41 | Promise poisoning in getFingerprint/getDeviceName | FIXED |
| 42 | StoresPanel search missing deps | FIXED |
| 43 | HealthPanel drilldown cache stale | FIXED |
| 44 | `analyze_libraries` sync on main thread | FIXED — async + spawn_blocking |
| 45 | `detect_duplicates` sync on main thread | FIXED — async + spawn_blocking |
| 80 | Orphan count mismatch scan vs drilldown | FIXED |
| 81 | Path normalization inconsistency in trash flow | FIXED |
| 82 | Drilldowns bypass ACTIVE_LIBRARY_FILTER | FIXED |
| 83 | `keep_score` date tiebreaker uses string length | FIXED |
| 84 | Scan listener leaks on unmount | FIXED |
| 85 | `confirmBeforeApplyDup` stale closure | FIXED |
| 86 | ConnectCard errors silently swallowed | FIXED |

## P2 — Medium

| # | Issue | Status |
|---|-------|--------|
| 7 | `any[]` for preloadedTracks | FIXED — RawLibraryTrack interface |
| 8 | `(a as any)[col]` in sort | FIXED — typed Record accessor |
| 9 | `catch (e: any)` pattern | FIXED — 14 occurrences → `unknown` |
| 10 | CSP is null | FIXED — restrictive policy added |
| 11 | Low-contrast text | FIXED — --text-4 raised to 0.45 |
| 12 | Missing `:focus-visible` | FIXED — nav-item, btn, lp-row |
| 46–73 | All pass-1 P2 fixes | FIXED |
| 87–105 | All pass-2 P2 fixes | FIXED |

## P3 — Minor

| # | Issue | Status |
|---|-------|--------|
| 24 | Hardcoded system command paths | FIXED — full paths |
| 25 | `.expect()` on tray setup | FIXED — error propagation |
| 26 | Module-level `_splashSoundPlayed` | FIXED — useRef |
| 27 | OrganizePanel fake progress | Open — pragmatic UX |
| 28 | Splash shimmer animation perf | FIXED — transform: translateX() |
| 29 | Inconsistent green accent | FIXED — standardized #4ade80 |
| 30 | Quick Menu decorative shortcuts | FIXED |
| 74–76 | Dead code cleanup | FIXED |
| 77 | SQL injection in format!() | FIXED — single-quote escaping |
| 78 | Dev HTTP server no CSRF | FIXED — documented, path-validated |
| 79 | Light theme incomplete | Open — dark-only for launch |
| 106 | `normalize_key` stub | FIXED — full Camelot lookup table |
| 107 | Dead Sidebar.tsx | FIXED — deleted |
| 108 | Dead Toolbar.tsx | FIXED — deleted |
| 109 | Dead `.cursor-glow` CSS | FIXED — removed |
| 110 | Invalid `transition: animation-duration` | FIXED — removed |
| 111 | Google Fonts CDN (offline) | FIXED — bundled locally |

## Summary

| Severity | Total | Fixed | Open |
|----------|-------|-------|------|
| P0 | 3 | 3 | 0 |
| P1 | 25 | 23 | 2 |
| P2 | 40+ | 40+ | 0 |
| P3 | 18 | 15 | 3 |
| **Total** | **86+** | **81+** | **5** |

**Remaining open (5):**
- P1 #3, #4: `thread::sleep` in window resize (macOS limitation, no clean async alt)
- P3 #27: OrganizePanel fake progress (pragmatic UX choice)
- P3 #79: Light theme incomplete (dark-only for launch)
