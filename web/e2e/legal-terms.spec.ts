import { test, expect } from "@playwright/test";

// The Terms of Use link on the iPhone paywall and in App Store Connect must resolve without a
// sign-in. It returned 404 before this page existed.
test.use({ storageState: { cookies: [], origins: [] } });

test("the Terms of Use are public and state the subscription facts the app relies on", async ({ page }) => {
  const response = await page.goto("/legal/terms");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/legal\/terms$/);
  await expect(page.getByRole("heading", { level: 1, name: "OneLedger Terms of Use" })).toBeVisible();
  for (const text of [/renews by itself/, /at least 24 hours before/, /7-day free trial/, /does not cancel a subscription/]) {
    await expect(page.getByText(text).first()).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Privacy Policy" })).toHaveAttribute("href", "/legal/privacy");
});
