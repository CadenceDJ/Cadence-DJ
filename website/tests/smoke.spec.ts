import { test, expect } from "@playwright/test";

test.describe("Public pages load", () => {
  test("homepage", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/Cadence/);
    await expect(page.locator("nav")).toBeVisible();
    await expect(page.locator("footer")).toBeVisible();
  });

  test("pricing page", async ({ page }) => {
    await page.goto("/pricing");
    await expect(page).toHaveTitle(/Pricing/);
    await expect(page.getByText("Free")).toBeVisible();
  });

  test("product page", async ({ page }) => {
    await page.goto("/product");
    await expect(page).toHaveTitle(/Product|Features/i);
  });

  test("guides index", async ({ page }) => {
    await page.goto("/guides");
    await expect(page).toHaveTitle(/Guides/i);
    // Should have at least one guide link
    const links = page.locator('a[href*="/guides/"]');
    await expect(links.first()).toBeVisible();
  });

  test("support page", async ({ page }) => {
    await page.goto("/support");
    await expect(page).toHaveTitle(/Support/i);
  });

  test("login page", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();
  });

  test("signup page", async ({ page }) => {
    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: /create your account/i })).toBeVisible();
  });
});

test.describe("Navigation", () => {
  test("nav links work", async ({ page }) => {
    await page.goto("/");
    // Click pricing link in nav
    await page.getByRole("link", { name: /pricing/i }).first().click();
    await expect(page).toHaveURL(/\/pricing/);
  });

  test("unauthenticated user redirected from /account", async ({ page }) => {
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("SEO", () => {
  test("sitemap is accessible", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("<urlset");
  });

  test("robots.txt is accessible", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("Sitemap:");
  });

  test("homepage has structured data", async ({ page }) => {
    await page.goto("/");
    const ldJson = page.locator('script[type="application/ld+json"]');
    await expect(ldJson.first()).toBeAttached();
  });
});

test.describe("Security headers", () => {
  test("security headers present", async ({ request }) => {
    const res = await request.get("/");
    expect(res.headers()["x-content-type-options"]).toBe("nosniff");
    expect(res.headers()["x-frame-options"]).toBe("DENY");
    expect(res.headers()["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });
});
