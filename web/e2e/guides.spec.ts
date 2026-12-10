import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { GUIDES } from "../lib/guides/definitions";

test("More search narrows the tools and offers the guides", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation").getByRole("button", { name: "More" }).filter({ visible: true }).click();
  const sheet = page.getByRole("dialog", { name: "More" });
  const search = sheet.getByRole("searchbox", { name: "Search tools" });

  await search.fill("zzzz");
  await expect(sheet.getByText("No tools found.")).toBeVisible();
  await search.fill("tutorial");
  await expect(sheet.getByRole("button", { name: "Settings" })).toBeHidden();
  await sheet.getByRole("button", { name: "Guides & help" }).click();
  await expect(page).toHaveURL(/\/guides$/);
});

test("a guide can be found, opened and followed to its page", async ({ page }) => {
  await page.goto("/guides");
  await page.getByRole("searchbox", { name: "Find a guide" }).fill("savings");
  await page.getByRole("link", { name: /Follow a savings goal/ }).click();
  await expect(page).toHaveURL(/\/guides\/goals$/);
  await page.getByRole("link", { name: "Open Goals" }).click();
  await expect(page).toHaveURL(/\/budgets\/goals$/);
});

test("every guide link points at a real page", async ({ page }) => {
  const hrefs = [...new Set(GUIDES.flatMap((g) => g.steps.flatMap((s) => s.link?.href ?? [])))];
  for (const href of hrefs) {
    const response = await page.goto(href);
    expect(response?.status(), href).toBeLessThan(400);
    await expect(page.getByText("This page could not be found"), href).toHaveCount(0);
    await expect(page.getByRole("heading", { name: /not found/i }), href).toHaveCount(0);
  }
});

test("an unknown guide is not found", async ({ page }) => {
  await page.goto("/guides/nope");
  await expect(page.getByRole("heading", { name: /Your first look/ })).toHaveCount(0);
});

test("the guides pages have no serious accessibility violations", async ({ page }) => {
  for (const path of ["/guides", "/guides/orientation"]) {
    await page.goto(path);
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.filter((v) => v.impact === "serious" || v.impact === "critical"), path).toEqual([]);
  }
});
