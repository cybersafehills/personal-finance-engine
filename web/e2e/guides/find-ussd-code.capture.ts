import { expect, test } from "@playwright/test";

import { prepareAccount, resetAccount } from "./account";
import { ClipRecorder } from "./recorder";

// Storyboard for a how-to guide: finding a USSD code in the directory.
// Search, open the code, and see that you dial it yourself. Under 5
// seconds, like every guide clip.

test.setTimeout(120_000);

test.afterAll(resetAccount);

test("find-ussd-code", async ({ page }) => {
  await prepareAccount("classic");
  await page.goto("/pay/ussd");
  await expect(page.getByRole("heading", { name: "USSD directory" })).toBeVisible();
  await page.waitForLoadState("networkidle");

  const clip = new ClipRecorder(page, "find-ussd-code");
  await clip.start();
  clip.mark("Search for your provider");
  const search = page.getByLabel("Search services");
  await clip.tap(search);
  await search.pressSequentially("MoMo", { delay: 110 });
  await expect(page).toHaveURL(/[?&]q=MoMo/);
  const code = page.getByRole("link", { name: /MTN MoMo main menu/ });
  await expect(code).toBeVisible();
  await clip.hold(500);
  clip.mark("Open the code you need");
  await clip.tap(code);

  await clip.pause();
  await expect(page).toHaveURL(/\/pay\/ussd\/mtn-momo-menu$/);
  await expect(page.getByRole("heading", { name: "MTN MoMo main menu" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await clip.resume();
  clip.mark("Copy it and dial it yourself");
  await clip.hold(1800);

  await clip.finish();
});
