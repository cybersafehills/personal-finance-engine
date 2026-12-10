import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// No accounts or financial transactions are created. Attribution and console
// mutations are tested against disposable PostgreSQL in the migration suite.
test.use({ storageState: { cookies: [], origins: [] } });
const code = "a".repeat(32);
test("public invitation preserves onboarding and does not disclose identity", async ({ page }) => {
  const response = await page.goto(`/join/${code}`);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["referrer-policy"]).toBe("no-referrer");
  expect(response?.headers()["cache-control"]).toContain("no-store");
  await expect(page.getByRole("heading", { name: "You’re invited to OneLedger" })).toBeVisible();
  const href = await page.getByRole("link", { name: "Create an account", exact: true }).getAttribute("href");
  expect(new URL(href!, "https://local.test").searchParams.get("next")).toBe(`/settings/referrals?code=${code}`);
  await expect(page.getByText(/Referral rewards are not currently available/)).toBeVisible();
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  const accessibility = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(accessibility.violations).toEqual([]);
});
test("malformed invitation and signed-out private/API access fail safely", async ({ page, request }) => {
  expect((await request.get("/join/not-a-code")).status()).toBe(404);
  await page.goto("/settings/referrals");
  await expect(page).toHaveURL(/\/login\?/);
  expect((await request.get("/api/mobile/referrals")).status()).toBe(401);
});
