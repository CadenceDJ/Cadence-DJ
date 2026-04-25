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
//   /tmp/cadence-claude-audit/01-onboarding-permissions.png        (light)
//   /tmp/cadence-claude-audit/01-onboarding-welcome.png            (light)
//   /tmp/cadence-claude-audit/01-onboarding-dark-permissions.png   (dark)
//   /tmp/cadence-claude-audit/01-onboarding-dark-welcome.png       (dark)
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

  // ── Pass 1: Onboarding (light theme) ──────────────────────────
  // Two captures from the same context: PermissionsGate first, then
  // the welcome step after the user clicks "Skip for Now". Skip is the
  // safest non-mutating bypass — it only sets React state
  // (permState = "skipped") and never invokes the real file-permission
  // IPC. Uses a separate browser context so localStorage is fully
  // isolated from the shell pass.
  await runOnboardingPass(browser, { name: "01-onboarding", colorScheme: undefined });

  // ── Pass 1c: Onboarding (dark theme) ──────────────────────────
  // Single capture of the welcome step under prefers-color-scheme: dark
  // so the audit has runtime evidence of the dark-mode background orbs
  // (audit predicted they'd be too subtle on bright displays).
  await runOnboardingPass(browser, { name: "01-onboarding-dark", colorScheme: "dark" });

  // ── Pass 2: Main shell (dark theme — seeded prefs, app lands in library) ──
  await runMainShellPass(browser, { suffix: "dark", colorScheme: "dark" });

  // ── Pass 3: Main shell (light theme — same surfaces under prefers-color-scheme: light) ──
  // Theme defaults to "auto" in prefs (no theme key seeded), so colorScheme
  // alone drives the resolved data-theme attribute via matchMedia.
  await runMainShellPass(browser, { suffix: "light", colorScheme: "light" });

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
// Drives the onboarding capture passes. Each pass:
//   1. Creates an isolated browser context (clean localStorage).
//   2. Injects the FORCE flag preface + the IPC shim.
//   3. Navigates to the dev server, dismisses splash, captures
//      PermissionsGate.
//   4. Clicks "Skip for Now" (safe non-mutating bypass), captures
//      the first Onboarding step (Welcome).
//
// `name` becomes the screenshot prefix; pass `name: "01-onboarding"` for
// light theme (produces `01-onboarding-permissions.png` and
// `01-onboarding-welcome.png`) or `name: "01-onboarding-dark"` for dark.
// `colorScheme` is forwarded to Playwright's newContext to set
// prefers-color-scheme on the page.
async function runOnboardingPass(browser, { name, colorScheme }) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(colorScheme ? { colorScheme } : {}),
  });
  await ctx.addInitScript({
    content: `
      try {
        localStorage.clear();
        sessionStorage.clear();
        localStorage.setItem("cadence_force_onboarding", "1");
      } catch {}
    `,
  });
  await ctx.addInitScript({ content: SHIM });

  const page = await makePage(ctx, name);
  await page.goto(BASE, { waitUntil: "networkidle" });
  await dismissSplash(page, name);

  // First capture: PermissionsGate.
  await page.waitForTimeout(700);
  await captureAt(page, `${name}-permissions`, "Onboarding — Permissions gate", async () => {});

  // Click "Skip for Now" — safe non-mutating bypass (handlePermSkip only
  // sets React state; never invokes the real Tauri permission IPC).
  try {
    await page.getByRole("button", { name: /skip for now/i }).click({ timeout: 4_000 });
  } catch (e) {
    recordLog(name, "warning", `skip-for-now click missed: ${String(e)}`);
  }

  // Second capture: Onboarding welcome / first step.
  await page.waitForTimeout(900);
  await captureAt(page, `${name}-welcome`, "Onboarding — Welcome (first step)", async () => {});

  await ctx.close();
}

// Drives a main-shell capture pass under a given prefers-color-scheme.
// `suffix` becomes the screenshot tail (e.g. "dark" → "02-library-dark.png",
// "light" → "02-library-light.png"). The shim seeds `cadence_onboarded` so
// the app skips Onboarding and lands directly in AppShell. The app's theme
// pref defaults to "auto", which resolves via matchMedia(prefers-color-scheme)
// — so `colorScheme` alone determines the rendered theme.
async function runMainShellPass(browser, { suffix, colorScheme }) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    colorScheme,
  });
  await ctx.addInitScript({ content: SHIM });

  const page = await makePage(ctx, `02-library-${suffix}`);
  await page.goto(BASE, { waitUntil: "networkidle" });

  await dismissSplash(page, `02-library-${suffix}`);

  try {
    await page.waitForSelector("button.nav-item", { timeout: 10_000, state: "attached" });
  } catch (e) {
    recordLog(`02-library-${suffix}`, "warning", `nav-item never appeared: ${String(e)}`);
  }
  await page.waitForTimeout(700);

  await captureAt(page, `02-library-${suffix}`, `Library (default landing view, ${suffix} theme)`, async () => {});

  await captureAt(page, `03-health-${suffix}`, `Library Health overview (${suffix} theme)`, async () => {
    await clickNavByDataId(page, "nav-library-health");
  });

  await captureAt(page, `04-sync-${suffix}`, `Library Sync (${suffix} theme)`, async () => {
    await clickNavByText(page, "Library Sync");
  });

  await captureAt(page, `05-organize-${suffix}`, `Organize Files Both-mode default (${suffix} theme)`, async () => {
    await clickNavByDataId(page, "nav-organize");
  });

  await captureAt(page, `06-backups-${suffix}`, `Backups (${suffix} theme)`, async () => {
    await clickNavByText(page, "Backups");
  });

  await ctx.close();
}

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
