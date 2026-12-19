import { expect, test } from "./fixtures";

// The Settings information architecture (master prompt sections 22-30 /
// section 110): seven named groups, each a clear destination, no
// duplicated Security entry, no standalone "Shared accounts".
test("Settings home shows the seven named groups", async ({ page }) => {
  await page.goto("/settings");

  for (const group of [
    "Profile & Preferences",
    "Accounts & Connections",
    "Spaces & Members",
    "Reports & Notifications",
    "Security & Privacy",
    "Billing & Plan",
  ]) {
    await expect(page.getByRole("heading", { name: group })).toBeVisible();
  }

  // The old flat list's confusing entries are gone.
  await expect(
    page.getByRole("heading", { name: "Shared accounts" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Privacy and security" }),
  ).toHaveCount(0);
});

test("Profile & region is editable from Settings", async ({ page }) => {
  await page.goto("/settings");
  await page.locator('main a[href="/settings/profile"]').click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await expect(
    page.getByRole("heading", { name: "Profile & region" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: /save changes/i })).toBeVisible();
});

test("Billing & Plan shows existing access and keeps checkout unavailable", async ({
  page,
}) => {
  await page.goto("/settings");
  await page.locator('main a[href="/settings/billing"]').click();
  await expect(page).toHaveURL(/\/settings\/billing$/);
  await expect(
    page.getByText("This Space is on the Existing access plan"),
  ).toBeVisible();
  await expect(page.getByText("Paid plans aren’t available to buy yet.", { exact: false })).toBeVisible();
  // The three plans for sale are listed (Free, Personal, Business), but none can be bought here:
  // one note says web checkout has not launched and no payment is taken, and the page offers no
  // buy, subscribe, upgrade or checkout control.
  for (const plan of ["Free", "Personal", "Business"]) {
    await expect(page.locator("main").getByRole("heading", { level: 2, name: plan, exact: true })).toBeVisible();
  }
  await expect(
    page.getByText("Checkout on the web has not launched, and no payment is taken here.", { exact: false }),
  ).toHaveCount(1);
  const main = page.locator("main");
  await expect(main.getByRole("button", { name: /buy|subscribe|upgrade|checkout|pay/i })).toHaveCount(0);
  await expect(main.getByRole("link", { name: /buy|subscribe|upgrade|checkout/i })).toHaveCount(0);
});

test("Security and Privacy are one group with two distinct pages", async ({
  page,
}) => {
  await page.goto("/settings");
  const group = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Security & Privacy" }) });
  await expect(group.locator('a[href="/settings/security"]')).toBeVisible();
  await expect(group.locator('a[href="/settings/privacy"]')).toBeVisible();
});
