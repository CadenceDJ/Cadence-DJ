# Cadence v0.8.1 — Audit Fix Plan (2026-03-16)

Full codebase audit across Rust backend, API routes, frontend, CSS, and config/deps.
59 total findings. Work top-down by severity.

---

## CRITICAL (10 items)

- [x] **C1: SQL injection via sqlcipher CLI** — `sanitize_sql_string` is insufficient for multi-statement CLI context. Paths from Serato binary format flow into `format!()` SQL. Strengthen sanitizer to reject semicolons, `--`, `/*`, `ATTACH`, `PRAGMA`. Long-term: migrate to rusqlite parameterized queries.
  - Files: `src-tauri/src/lib.rs:4927-4940, 5632-5722, 7086-7099`
  - Validate: `cargo check`

- [x] **C2: Command injection via `find_sqlcipher()` `which` fallback** — Unvalidated PATH lookup. Validate resolved path is absolute, starts with `/`, and binary exists before use.
  - Files: `src-tauri/src/lib.rs:4738-4753`
  - Validate: `cargo check`

- [x] **C3: `validate_file_path` bypass on non-existent files** — Canonicalize failure falls back to raw string prefix match. `../../etc/passwd` passes. Reject path entirely when canonicalize fails instead of falling back.
  - Files: `src-tauri/src/lib.rs:37-65`
  - Validate: `cargo check`

- [ ] **C4: Rotate AUTH_SECRET on Vercel** — Current value is `cadence-dev-secret-change-in-prod`. All sessions are forgeable. Generate strong secret: `openssl rand -base64 32`, set in Vercel dashboard. Also add minimum entropy validation in `jwt.ts`.
  - Files: `website/src/lib/auth/jwt.ts:8-15`, Vercel dashboard
  - Validate: `npx next build`

- [x] **C5: Backup `sizeBytes` quota is client-provided and never verified** — Client lies about size, uploads unlimited data. Enforce Content-Length constraint in R2 presigned URL, or verify actual size in `/complete` endpoint.
  - Files: `website/src/app/api/backup/presign/route.ts:76`, `website/src/lib/backup.ts:208`, `website/src/lib/r2.ts`
  - Validate: `npx next build`

- [x] **C6: Unsubscribe endpoint has zero auth** — Raw UUID deletes any waitlist entry. Add HMAC-signed unsubscribe token.
  - Files: `website/src/app/api/unsubscribe/route.ts:6-33`
  - Validate: `npx next build`

- [x] **C7: Desktop OAuth callback leaks tokens in URL query params** — Issue one-time code, exchange via HTTPS POST instead of passing tokens directly.
  - Files: `website/src/app/api/auth/desktop-oauth-callback/route.ts:89-94`
  - Validate: `npx next build`

- [x] **C8: CSS `--accent` token undefined in AppShell.css** — Used in 4 places in App.css but only defined in orphaned Onboarding.css. Playlist active indicator and track row active bar are invisible. Add `--accent: #D85C74` to AppShell.css `:root`.
  - Files: `src/AppShell.css` (add to `:root` block around line 26)
  - Validate: visual check in dev mode

- [x] **C9: `.search-bar` defined in App.css AND AppShell.css with conflicting geometry** — Remove the App.css definition (lines 70-90 + light theme at 223-231). AppShell's is the correct one.
  - Files: `src/App.css:70-90, 223-231`
  - Validate: visual check in dev mode

- [x] **C10: Onboarding.css is never imported — 1500 lines of dead CSS** (deleted — component uses inline styles) — Either add `import "./Onboarding.css"` to Onboarding.tsx (after scoping `:root` vars to `.ob`) or delete the file. Must scope tokens before importing to avoid global pollution (see M7).
  - Files: `src/Onboarding.css`, `src/Onboarding.tsx`
  - Validate: visual check of onboarding flow

---

## HIGH (18 items)

- [x] **H1: Path traversal via Serato crate name** — `sr:crate:../../Library/Passwords` escapes Subcrates dir. Validate `crate_name` contains no `/`, `..`, or null bytes.
  - Files: `src-tauri/src/lib.rs:2988-3002, 6964, 7123`

- [x] **H2: `open_url_fallback` insufficient URL validation** — `starts_with("http")` allows SSRF and phishing via `@` in URL. Parse with `url::Url` and validate host against allowlist.
  - Files: `src-tauri/src/lib.rs:3655-3663`

- [x] **H3: Unbounded memory in `analyze_waveform_sync`** — No cap on decoded samples. Add max ~30 min limit.
  - Files: `src-tauri/src/lib.rs:3487-3510`

- [x] **H4: Race condition in `consolidation_execute` stale preview** — Add timestamp to cache, reject if stale. Also fix `dest_root` missing trailing slash in path check at line 6212.
  - Files: `src-tauri/src/lib.rs:6104-6107, 6204-6212`

- [x] **H5: No HTTP security headers in Next.js** — Add `headers()` to `next.config.ts`: X-Frame-Options, HSTS, nosniff, Referrer-Policy, Permissions-Policy.
  - Files: `website/next.config.ts`

- [ ] **H6: `next-auth` pinned to beta** — `^5.0.0-beta.30` in production. Pin to latest stable or audit changelog for security fixes.
  - Files: `website/package.json:29`

- [x] **H7: Missing ON DELETE CASCADE on `devices.user_id`** — Orphaned device records on user deletion. New migration needed.
  - Files: `website/drizzle/`, `website/src/lib/db/schema.ts`

- [x] **H8: Referral redemption TOCTOU race** — No transaction around check+insert. Wrap in `db.transaction()` and add unique constraint on `referred_id`.
  - Files: `website/src/app/api/referral/redeem/route.ts:44-67`

- [x] **H9: `mapPriceToPlan` defaults unknown prices to "pro"** — Should reject/log instead of granting paid features silently.
  - Files: `website/src/app/api/webhooks/stripe/route.ts:155-163`

- [x] **H10: `handleRemoveRefs` silently swallows errors** — No toast on failure. User thinks track was removed but DB unchanged. Add `toast.error()`.
  - Files: `src/panels/LibraryPanel.tsx:1480-1483`

- [x] **H11: `loadStatus` retry timeout not cancelled on unmount** — Causes state update on unmounted component. Store timeout ID, cancel in cleanup.
  - Files: `src/panels/StoresPanel.tsx:514-596`

- [x] **H12: Space key plays audio globally** — Fires even when focus is outside LibraryPanel. Add view/panel check before handling.
  - Files: `src/panels/LibraryPanel.tsx:1355-1374`

- [x] **H13: SoundCloud token never refreshed on expiry** — Unlike Spotify, no refresh flow. Silently fails with 401.
  - Files: `website/src/app/api/metadata/search/route.ts:188-219`

- [x] **H14: Duplicate `@keyframes vinylSpin`** — Defined in both AppShell.css and BackupsPanel.css. Remove from BackupsPanel.css:335.
  - Files: `src/panels/BackupsPanel.css:335`

- [x] **H15: Duplicate `@keyframes fadeSlideUp`, `fadeIn`, `htSpin`** — Remove from HealthPanel.css:1462-1470 and LibraryPanel.css:370.
  - Files: `src/panels/HealthPanel.css:1462-1470`, `src/panels/LibraryPanel.css:370`

- [x] **H16: `fb-nudge` references `ub-slide-in` keyframe from UpdateBanner.css** — Will break if load order changes. Define in AppShell.css or use existing keyframe.
  - Files: `src/AppShell.css:1174`

- [x] **H17: `transition: width` on progress bars** — Layout thrash. Switch to `transform: scaleX()` with `transform-origin: left` in BackupsPanel, SyncPanel, OrganizePanel, LibraryPanel, TrayApp.
  - Files: Multiple CSS files (see audit)

- [x] **H18: Missing `prefers-reduced-motion` in animated panel CSS files** — BackupsPanel, FeedbackPanel, SettingsPanel, AccountPanel, Commander have animations with no motion guard.
  - Files: Multiple CSS files (see audit)

---

## MEDIUM (18 items)

- [x] **M1: `set_window_size` blocks async runtime with thread::sleep** — Use `tokio::time::sleep` or `spawn_blocking`.
  - Files: `src-tauri/src/lib.rs:3745, 3752`

- [x] **M2: `ensure_rb_lookup` SQL injection** — Same `sanitize_sql_string` + format! pattern as C1. Fixed by C1's sanitizer hardening.
  - Files: `src-tauri/src/lib.rs:6539-6562`

- [x] **M3: `waveform_cache_key` uses unstable `DefaultHasher`** — Not stable across Rust versions. Use FNV-1a or SHA-256.
  - Files: `src-tauri/src/lib.rs:3392-3407`

- [x] **M4: Rate limiter x-forwarded-for takes leftmost IP (client-controlled)** — Use rightmost or `x-real-ip` header on Vercel.
  - Files: `website/src/lib/rate-limit.ts:64-70`

- [x] **M5: `softDeleteBackup` ownership check and delete not atomic** — Combine into single query with userId filter.
  - Files: `website/src/lib/backup.ts:297-310`

- [x] **M6: Admin set-password doesn't force password change** — Add `mustChangePassword` flag.
  - Files: `website/src/app/api/admin/users/[id]/set-password/route.ts:41-45`

- [x] **M7: Onboarding.css `:root` token conflicts** (moot — file deleted in C10) — Scope to `.ob` before importing (prerequisite for C10).
  - Files: `src/Onboarding.css:10-35`

- [ ] **M8: `website-animated/` directory has production secrets** — Verify never committed, delete from disk.
  - Files: `website-animated/.env.local`

- [ ] **M9: `NEXT_PUBLIC_APP_URL` has trailing `\n`** — Fix in Vercel env vars.
  - Files: Vercel dashboard

- [ ] **M10: `style-src 'self'` may block inline styles in production** — Test release build for CSP violations.
  - Files: `src-tauri/tauri.conf.json:32`

- [x] **M11: SVG gradient IDs in WaveformBar are global** — Will collide if rendered twice. Add unique prefix.
  - Files: `src/panels/LibraryPanel.tsx:309-336`

- [x] **M12: OAuth state not validated locally in StoresPanel** — Unlike authClient, no local state comparison before exchange.
  - Files: `src/panels/StoresPanel.tsx:520-578`

- [x] **M13: HealthPanel drilldown cache never cleared after scan** — Call `clearDrilldownCache()` when scan completes.
  - Files: `src/panels/HealthPanel.tsx:222-226`

- [x] **M14: `!important` in `.acct-oauth-google` border** — Remove, fix with selector ordering.
  - Files: `src/AppShell.css:880, 891`

- [x] **M15: Hidden DOM elements (`.fb-cat-desc`, `.fb-reward-desc`)** — CSS `display:none` but still rendered. Remove from JSX or conditionally render.
  - Files: `src/panels/FeedbackPanel.css:113-115, 229-231`, `src/panels/FeedbackPanel.tsx`

- [ ] **M16: Hardcoded `rgba` brand colors instead of tokens** — ~130 instances across panel CSS. Convert to `rgba(var(--token-rgb), opacity)` pattern.
  - Files: Multiple panel CSS files

- [x] **M17: `transition: all` in Toast.css and panel buttons** — Specify only needed properties.
  - Files: `src/components/Toast.css:49`, multiple panel CSS files

- [x] **M18: `desktop-oauth-callback` accepts `dev` flag from query string** — Should only accept from signed cookie.
  - Files: `website/src/app/api/auth/desktop-oauth-callback/route.ts:74-84`

---

## LOW (6 items)

- [x] **L1: `.search-bar` duplicate rule blocks in AppShell.css** — Merge consecutive blocks at lines 406-413.
  - Files: `src/AppShell.css:406-413`

- [x] **L2: `--border-glass-strong` and `--border-strong` identical** — Consolidate to one token.
  - Files: `src/AppShell.css:49-50`

- [x] **L3: `nav-section-body` max-height 2000px collapse animation** — Switch to CSS Grid rows for smooth easing.
  - Files: `src/AppShell.css:276-285`

- [x] **L4: LibraryPanel `source` cast allows `"rb+sr"` at runtime** — Add type guard.
  - Files: `src/panels/LibraryPanel.tsx:950`

- [x] **L5: FeedbackPanel screenshot body size not enforced server-side** — Add Content-Length check.
  - Files: `website/src/app/api/feedback/route.ts`

- [x] **L6: Consolidate 3 identical spin keyframes** — `vinylSpin`, `htSpin`, `acct-spin` are identical. Keep one.
  - Files: `src/AppShell.css:135, 623, 862`

---

## ALREADY FIXED (from prior session)

- [x] Mutex poisoning — all 37 lock sites already use proper error handling
- [x] URL validation bypass in `upload_file_to_url` — label-by-label hostname matching
- [x] 16 ungated commands now have entitlement checks
- [x] CORS: `http://tauri.localhost` added to allowed origins
- [x] CORS: 5 account API routes now have CORS handlers
- [x] OAuth state token replay — `peekStateToken()` prevents JTI consumption in callback
- [x] TIDAL added to dev OAuth server path validation
- [x] StoresPanel error feedback on exchange failure + loadStatus auth retry
- [x] window-vibrancy 0.5.3 -> 0.7.1
- [x] HealthPanel "0 tracks removed" no longer shown when rekordboxRemoved === 0
- [x] Ralph installed and enabled

## Notes
- C4 and M9 require Vercel dashboard changes (not code)
- C10 depends on M7 (scope Onboarding.css tokens before importing)
- M2 will be fixed automatically when C1 is fixed
- Always run `cargo check` after Rust changes and `npx next build` after website changes
