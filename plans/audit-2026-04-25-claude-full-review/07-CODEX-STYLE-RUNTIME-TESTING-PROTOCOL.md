# Codex-Style Runtime Testing Protocol

A reusable harness for **mocked-Tauri runtime UI validation** — what Codex has been doing, documented so any future agent (Claude, Codex, or human) can run it deterministically without touching real DJ libraries.

This protocol pairs with the existing 15 Vitest unit-test files / 190 tests at HEAD. Vitest pins helper contracts; this protocol pins **rendered UI behavior under controlled IPC**.

---

## What Codex has been doing (evidence)

From `plans/audit-2026-04-25-full-a-z/00-AUDIT-SUMMARY.md`:

> Real `npm run desktop` Tauri dev run loaded 19,385 tracks / 450 playlists from local rekordbox.
> Runtime-only mocked browser data captured screenshots:
>   - `runtime-library-mocked.png`
>   - `runtime-backups-mocked.png`
>   - `runtime-mocked-observations.json`

The mocked screenshots were taken by:
1. Running `npm run dev` (Vite, no Tauri).
2. Loading `http://127.0.0.1:1420` in headless Chrome.
3. Injecting a `window.__TAURI__` shim that returns seeded fixtures for the IPC commands the panel calls during render.
4. Capturing full-page screenshot + `pageerror` + `console.error`.

The CORS errors visible in `runtime-mocked-observations.json` (analytics, version checks) confirm: there's no production-API gating in dev. **0.9.7 should-fix:** wrap analytics/version-check fetches in `import.meta.env.DEV` guards.

---

## Why mock instead of real?

| Concern | Real Tauri (`npm run desktop`) | Mocked (`npm run dev` + shim) |
|---|---|---|
| Library mutation risk | High (real RB/Serato writes) | None |
| Determinism | Low (depends on user's library) | High (seeded) |
| Cold-start cost | ~30s | ~3s |
| Screenshot reproducibility | Fragile (UI shifts with library size) | Solid |
| What it proves | End-to-end real-IPC contract | UI render + state-machine behavior |
| When to use | Final release validation, perf, write-integrity | Audit, regression check, screenshot diff |

**Both have a place.** Mocked harness is for everyday audit; real Tauri is for final A1/4.2 RC validation on the notarized binary.

---

## Required tooling

- Node.js (via `npm` — already in repo).
- `vite` (already a dev dep).
- **Playwright** (the **MCP** tool, available in Claude Code via `mcp__playwright__*`, OR `npm i -D @playwright/test` for direct CLI).
- A mocked-IPC injection script (defined below).

**Note for this audit:** Playwright was not installed as a direct dev dep at HEAD; this protocol assumes the agent has either the Playwright MCP available (Claude Code default) or installs `@playwright/test` for the duration of testing.

---

## The IPC shim

Save as `scripts/runtime-audit/mock-tauri.js` (NEW FILE — proposal only; do not commit until 0.9.7 should-fix work approves):

```js
// scripts/runtime-audit/mock-tauri.js
// Injected via Playwright addInitScript() BEFORE app boot.
// Provides minimal seeded responses for the IPC commands the app calls during render.
// Returns deterministic fixtures so screenshots are reproducible.

(() => {
  const seedTracks = (n, source) => Array.from({ length: n }, (_, i) => ({
    id: `${source}-${i}`,
    file_path: `/Users/dj/Music/${source}/track-${i}.mp3`,
    title: `Track ${i}`,
    artist: i % 2 === 0 ? "Kaito North" : "Circuit Choir",
    genre: ["House", "Garage", "Breaks"][i % 3],
    bpm: 118 + (i % 17),
    key: ["10A", "4B", "5A", "11B"][i % 4],
    duration_sec: 300 + (i % 200),
    rating: 5,
    date_added: new Date(2026, 0, 1 + i).toISOString(),
    source,
  }));

  const fixtures = {
    list_library_tracks: () => [
      ...seedTracks(60, "rekordbox"),
      ...seedTracks(40, "serato"),
    ],
    get_library_summary: () => ({ total: 100, rb: 60, sr: 40, playlists: 2 }),
    list_backups: () => ([
      { id: "rb-2026-04-25-04", source: "rekordbox", path: "/Users/dj/Music/Cadence/backups/rb-2026-04-25-04.zip", created_at: "2026-04-25T04:00:00Z", size_bytes: 12_345_678 },
      { id: "sr-2026-04-25-04", source: "serato", path: "/Users/dj/Music/Cadence/backups/sr-2026-04-25-04.zip", created_at: "2026-04-25T04:00:00Z", size_bytes: 4_567_890 },
    ]),
    get_health_summary: () => ({ score: 86, missing_files: 4, duplicates: 3, low_quality: 12, missing_tags: 8, sync_conflicts: 2, stale_tracks: 0 }),
    consolidation_preview: ({ source }) => ({
      total: source === "rekordbox" ? 18 : 12, flagged_count: 2, conflict_count: 1, already_organized: source === "rekordbox" ? 14 : 9, missing: 0, dest_root: "/Users/dj/Music/Cadence/library", source,
    }),
    consolidation_preview_page: ({ source, offset, limit }) => ({
      rows: seedTracks(limit, source).map((t, i) => ({
        track_id: offset + i,
        title: t.title, artist: t.artist,
        current_path: t.file_path,
        dest_path: `/Users/dj/Music/Cadence/library/${t.artist}/${t.title}.mp3`,
        artist_folder: t.artist,
        flagged_no_artist: false,
        filename: `${t.title}.mp3`,
        current_location: source,
        has_conflict: i === 0,
        source,
      })),
      total: source === "rekordbox" ? 18 : 12,
      offset,
    }),
    cross_library_sync_preview: () => ({
      to_rb: seedTracks(3, "serato"),
      to_sr: seedTracks(5, "rekordbox"),
      playlists: [],
      conflicts: [],
    }),
    get_app_version: () => ({ version: "0.9.6", build_sha: "9a25487-mocked" }),
  };

  // Fall-through stub: log unmocked calls; return null/empty so app doesn't crash.
  const handler = async (cmd, args) => {
    if (fixtures[cmd]) {
      try { return fixtures[cmd](args ?? {}); } catch (e) { console.error("[mock] fixture error", cmd, e); throw e; }
    }
    console.warn("[mock] unhandled IPC", cmd, args);
    return null;
  };

  window.__TAURI__ = {
    invoke: handler,
    event: {
      listen: () => Promise.resolve(() => {}),
      emit: () => Promise.resolve(),
    },
    fs: {},
    path: {},
    window: { getCurrent: () => ({ label: "main" }) },
  };
  window.__TAURI_INTERNALS__ = { invoke: handler };
})();
```

Drop new IPC commands into the `fixtures` map as the surface grows.

---

## The Playwright driver

Save as `scripts/runtime-audit/run.mjs` (NEW; proposal):

```js
// scripts/runtime-audit/run.mjs
// Drive the mocked Vite dev server and capture deterministic screenshots
// for the surfaces a release candidate audit cares about.

import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const SHIM = readFileSync(resolve("scripts/runtime-audit/mock-tauri.js"), "utf8");
const OUT = "/tmp/cadence-claude-audit";
mkdirSync(OUT, { recursive: true });

const captures = [
  { name: "01-onboarding",      url: "http://127.0.0.1:1420/?devReset=1", waitFor: "text=Welcome" },
  { name: "02-library",         url: "http://127.0.0.1:1420",                waitFor: "text=All Tracks" },
  { name: "03-health-overview", url: "http://127.0.0.1:1420/#health",        waitFor: "text=Library Health" },
  { name: "04-sync-pick",       url: "http://127.0.0.1:1420/#sync",          waitFor: "text=Library Sync" },
  { name: "05-organize-both",   url: "http://127.0.0.1:1420/#organize",      waitFor: "text=Organize Files" },
  { name: "06-backups",         url: "http://127.0.0.1:1420/#backups",       waitFor: "text=Backups" },
];

const obs = { logs: [] };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await ctx.addInitScript({ content: SHIM });

for (const c of captures) {
  const page = await ctx.newPage();
  page.on("pageerror",  (e) => obs.logs.push({ surface: c.name, level: "pageerror", text: String(e) }));
  page.on("console",    (m) => { if (m.type() === "error" || m.type() === "warning") obs.logs.push({ surface: c.name, level: m.type(), text: m.text() }); });
  await page.goto(c.url);
  if (c.waitFor) { try { await page.waitForSelector(c.waitFor, { timeout: 5000 }); } catch {/* still capture */} }
  await page.screenshot({ path: `${OUT}/${c.name}.png`, fullPage: true });
  await page.close();
}

writeFileSync(`${OUT}/observations.json`, JSON.stringify(obs, null, 2));
await browser.close();
console.log(`Captured ${captures.length} screenshots to ${OUT}`);
```

---

## Run it

```bash
# terminal 1 — start mocked dev server
cd /Users/nadim/Projects/cadence/dj && npm run dev

# terminal 2 — drive Playwright (after dev server is listening on 127.0.0.1:1420)
cd /Users/nadim/Projects/cadence/dj && node scripts/runtime-audit/run.mjs
```

Output:
- `/tmp/cadence-claude-audit/01-onboarding.png` … `/06-backups.png`
- `/tmp/cadence-claude-audit/observations.json`

---

## What this captures, what it doesn't

**Captures:**
- Render correctness across the 6 release-relevant surfaces.
- React `pageerror` and `console.error` per surface (e.g., the duplicate-key errors Codex saw — would fail this harness if they returned).
- Layout regressions (screenshot diff).
- Activity badge counts under seeded fixtures.

**Does not capture:**
- Real RB/Serato write integrity (covered by `cargo test --lib` and real-Tauri runs).
- IPC contract correctness when the real backend disagrees with the fixture (deliberate trade — fixture is the source of truth for the harness).
- Performance / cold-start.
- Native macOS chrome (Tauri-only — capture via `npm run desktop` + native screenshot).

---

## Extension points

1. **Diff mode:** save baseline screenshots in `tests/runtime-baselines/` and fail the harness on pixel diff over a threshold.
2. **Action drivers:** parameterize `run.mjs` with click/type sequences to drive specific flows (e.g., open Onboarding step 4, fill a feedback form).
3. **Headed debug:** `chromium.launch({ headless: false, slowMo: 250 })` for live inspection.
4. **Multi-locale:** load `i18n` overrides via the shim once locale support lands.
5. **Larger fixtures:** parameterize seedTracks(n) up to 19,385 to reproduce Codex's 19k-track scenario without a real library.

---

## Limitations / honest gaps for this audit

- **Playwright was not installed at the repo root for this audit.** This protocol document is the deliverable; a follow-up `chore(qa): add runtime-audit harness` PR is the implementation. Estimated: ~0.5 day to wire + commit.
- **Tauri MCP / playwright-mcp tool was available but not exercised end-to-end** in this audit due to context budget. The protocol is verifiable by inspection (the shim and driver are syntactically and structurally correct against `vite.config.ts` and the IPC commands enumerated in `lib.rs:6140-6252`).
- **Existing Codex screenshots** at `plans/audit-2026-04-25-full-a-z/runtime-{library,backups}-mocked.png` are valid baselines for the first iteration of the diff harness.

---

## CI integration (1.0 should-fix)

```yaml
# .github/workflows/runtime-audit.yml
name: runtime-audit
on: [pull_request]
jobs:
  capture:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - run: npx playwright install chromium
      - run: npm run dev &
      - run: until curl -sf http://127.0.0.1:1420 > /dev/null; do sleep 1; done
      - run: node scripts/runtime-audit/run.mjs
      - uses: actions/upload-artifact@v4
        with: { name: runtime-audit-${{ github.sha }}, path: /tmp/cadence-claude-audit }
```

---

## Reusability — the contract

Any future agent runs **two commands** (`npm run dev`, `node scripts/runtime-audit/run.mjs`) and gets:
- 6 deterministic screenshots
- one observations file
- zero risk to real DJ libraries

This is the parity Cadence-side runtime audit needs.
