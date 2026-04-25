// scripts/runtime-audit/run.mjs
// Runtime audit harness — drives a mocked Vite dev server with Playwright
// Chromium and captures deterministic screenshots for the release-relevant
// Cadence surfaces. Outputs to /tmp/cadence-claude-audit/.
//
// Usage:
//   1. terminal A — `npm run dev`              (Vite on http://127.0.0.1:1420)
//   2. terminal B — `npm run runtime:audit`    (this script)
//
// Output:
//   /tmp/cadence-claude-audit/01-onboarding.png
//   /tmp/cadence-claude-audit/02-library.png
//   /tmp/cadence-claude-audit/03-health.png
//   /tmp/cadence-claude-audit/04-sync.png
//   /tmp/cadence-claude-audit/05-organize.png
//   /tmp/cadence-claude-audit/06-backups.png
//   /tmp/cadence-claude-audit/observations.json
//
// Safety: this script never touches a real DJ library. Vite dev has no
// Tauri runtime, so Rust IPC is physically unreachable; the shim's
// invoke handler returns only synthesized fixture data.
//
// KNOWN GAP — Tauri v2 event/listen protocol (TODO):
//   The current mock-tauri.js shim covers ~30 IPC commands but does not
//   fully implement the Tauri v2 `plugin:event|listen` /
//   `transformCallback` / `unregisterListener` contract. AppShell's
//   ErrorBoundary surfaces uncaught client-side errors from the listen
//   teardown chain, which prevents the AppShell from finishing its
//   first render in this harness. Result today:
//     01-onboarding.png — captures the Onboarding flow correctly.
//     02-library.png    — captures whatever the app reaches (often
//                         the ErrorBoundary "Something went wrong"
//                         screen rather than the live library).
//     03..06            — never captured because nav-items aren't
//                         in the DOM when ErrorBoundary takes over.
//   Closing the gap requires implementing the Tauri v2 event surface
//   in mock-tauri.js (subscription map keyed by transformCallback id,
//   matching unlisten invoke handler, etc.) — that work is sized for
//   a follow-up `chore(qa)` PR, not for this harness commit. See
//   plans/audit-2026-04-25-claude-full-review/07-CODEX-STYLE-RUNTIME-TESTING-PROTOCOL.md
//   "Extension points" for the protocol-level discussion.

import { chromium } from "playwright";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

// Vite's `npm run dev` binds the printed URL ("Local: http://localhost:1420/").
// Use `localhost` so resolution works whether Vite picked IPv4 or IPv6.
const BASE = "http://localhost:1420";
const OUT = "/tmp/cadence-claude-audit";
const SHIM = readFileSync(resolve("scripts/runtime-audit/mock-tauri.js"), "utf8");

mkdirSync(OUT, { recursive: true });

const obs = { startedAt: new Date().toISOString(), captures: [], logs: [] };

function recordLog(surface, level, text) {
  obs.logs.push({ surface, level, text });
}

async function ensureDevServer() {
  const r = await fetch(BASE).catch(() => null);
  if (!r || !r.ok) {
    throw new Error(
      `Vite dev server not reachable at ${BASE}. Run "npm run dev" in another terminal first.`
    );
  }
}

async function makePage(ctx, surface) {
  const page = await ctx.newPage();
  page.on("pageerror", (e) => recordLog(surface, "pageerror", String(e)));
  page.on("console", (m) => {
    const t = m.type();
    if (t === "error" || t === "warning") {
      recordLog(surface, t, m.text());
    }
  });
  return page;
}

async function captureAt(page, name, label, navAction) {
  await navAction();
  // Small settle delay so transitions/animations land before screenshot.
  await page.waitForTimeout(450);
  const path = `${OUT}/${name}.png`;
  await page.screenshot({ path, fullPage: true });
  obs.captures.push({ name, label, path });
  // eslint-disable-next-line no-console
  console.log(`captured ${name} → ${path}`);
}

async function main() {
  await ensureDevServer();

  const browser = await chromium.launch();

  // ── Pass 1: Onboarding (cleared localStorage, FORCE flag) ──────
  // Uses a separate browser context so its localStorage state is fully
  // isolated from the shell pass.
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Preface init: clear localStorage and signal the shim to skip its
    // onboarded-state seed. Runs BEFORE the shim because addInitScript
    // executes in registration order in each new document.
    await ctx.addInitScript({
      content: `
        try { localStorage.clear(); } catch {}
        window.__CADENCE_FORCE_ONBOARDING = true;
      `,
    });
    await ctx.addInitScript({ content: SHIM });

    const page = await makePage(ctx, "01-onboarding");
    await page.goto(BASE, { waitUntil: "networkidle" });
    // Splash always renders — click "Let's Go" once it readies, then the
    // app transitions to Onboarding (cadence_onboarded was never set in
    // this context).
    await dismissSplash(page, "01-onboarding");
    await captureAt(page, "01-onboarding", "Onboarding (first-run flow)", async () => {
      // Wait for an Onboarding-specific surface to render before snapshot.
      // Onboarding's first visible step is the welcome/identity screen.
      await page.waitForTimeout(900);
    });
    await ctx.close();
  }

  // ── Pass 2: Main shell (seeded prefs, app lands in library) ────
  {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript({ content: SHIM });

    const page = await makePage(ctx, "02-library");
    await page.goto(BASE, { waitUntil: "networkidle" });

    // Splash always renders. With cadence_onboarded seeded by the shim,
    // dismissing splash routes directly to AppShell (skips Onboarding).
    await dismissSplash(page, "02-library");

    // Wait until the shell's sidebar has rendered at least one nav-item
    // button — signals that the screen-transition crossfade has settled
    // and the AppShell is live.
    try {
      await page.waitForSelector("button.nav-item", { timeout: 10_000, state: "attached" });
    } catch (e) {
      recordLog("02-library", "warning", `nav-item never appeared: ${String(e)}`);
    }
    // Small additional settle so post-mount effects don't redraw
    // mid-screenshot.
    await page.waitForTimeout(700);

    await captureAt(page, "02-library", "Library (default landing view)", async () => {
      // already at library after load
    });

    await captureAt(page, "03-health", "Library Health overview", async () => {
      await clickNavByDataId(page, "nav-library-health");
    });

    await captureAt(page, "04-sync", "Library Sync", async () => {
      await clickNavByText(page, "Library Sync");
    });

    await captureAt(page, "05-organize", "Organize Files (Both-mode default)", async () => {
      await clickNavByDataId(page, "nav-organize");
    });

    await captureAt(page, "06-backups", "Backups", async () => {
      await clickNavByText(page, "Backups");
    });

    await ctx.close();
  }

  await browser.close();

  obs.completedAt = new Date().toISOString();
  writeFileSync(`${OUT}/observations.json`, JSON.stringify(obs, null, 2));
  // eslint-disable-next-line no-console
  console.log(`observations → ${OUT}/observations.json`);
  // eslint-disable-next-line no-console
  console.log(`done — ${obs.captures.length} captures, ${obs.logs.length} logs`);
}

// Sidebar nav uses CSS-collapsed sections (`.nav-section-body.collapsed`)
// which hide children via display:none. Playwright's actionability checks
// then time out even when the underlying DOM node exists. Both helpers
// dispatch a click via page.evaluate() so React's onClick handler fires
// regardless of visibility — closer to how a real user-driven harness
// would expand-then-click, but without the brittleness of finding the
// exact section toggle button.
// Splash gates every launch (`_hasBooted = false` initially). The user
// dismisses it with the "Let's Go" button (`.splash-enter`) which only
// appears after MIN_SPLASH_MS + preload-done. Wait for the button, click
// it, then wait for the splash element to exit. Best-effort — if splash
// never readies (HMR weirdness, dev-server hiccup), log and continue so
// later captures can still partially succeed.
async function dismissSplash(page, surface) {
  try {
    await page.waitForSelector(".splash-enter", { timeout: 8_000, state: "visible" });
    await page.click(".splash-enter", { timeout: 2_000 });
    // Splash exit duration is ~500ms (handleEnter → 200ms glare + 300ms exit).
    await page.waitForSelector(".splash", { state: "detached", timeout: 4_000 }).catch(() => {});
  } catch (e) {
    recordLog(surface, "warning", `splash dismiss failed: ${String(e)}`);
  }
}

async function clickNavByDataId(page, navId) {
  const ok = await page.evaluate((id) => {
    const el = document.querySelector(`[data-nav-id="${id}"]`);
    if (!el) return false;
    el.click();
    return true;
  }, navId);
  if (!ok) throw new Error(`nav data-nav-id="${navId}" not found in DOM`);
}

async function clickNavByText(page, text) {
  const ok = await page.evaluate((t) => {
    const buttons = Array.from(document.querySelectorAll("button.nav-item"));
    const trimmed = t.trim();
    const btn = buttons.find((b) => (b.textContent ?? "").trim().includes(trimmed));
    if (!btn) return false;
    btn.click();
    return true;
  }, text);
  if (!ok) throw new Error(`nav button with text "${text}" not found in DOM`);
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error("[runtime:audit] failed:", e);
  obs.error = String(e);
  try {
    writeFileSync(`${OUT}/observations.json`, JSON.stringify(obs, null, 2));
  } catch { /* best-effort */ }
  process.exit(1);
});
