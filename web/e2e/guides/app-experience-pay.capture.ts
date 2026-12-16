import { expect, test, type BrowserContext } from "@playwright/test";

import { payButton } from "../fixtures";
import { LAUNCH_COOKIE, prepareAccount, resetAccount } from "./account";
import { ClipRecorder } from "./recorder";

// Storyboard for the "Want OneLedger to open on Pay?" suggestion clip:
// Classic opens on the dashboard and needs a tap to reach Pay; Express
// opens straight on Pay. Kept under 5 seconds so it can play once
// without needing a pause control (WCAG 2.2.2). Runs only in the
// guide-clips Playwright project (never in the normal e2e run), against
// the disposable local stack.

test.setTimeout(120_000);

async function launch(context: BrowserContext) {
  await context.clearCookies({ name: LAUNCH_COOKIE });
}

test.afterAll(resetAccount);

test("app-experience-pay", async ({ page, context }) => {
  await prepareAccount("classic");

  // Warm-up load, off camera, so fonts and data are cached.
  await launch(context);
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  await launch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState("networkidle");

  const clip = new ClipRecorder(page, "app-experience-pay");
  await clip.start();
  clip.mark("Classic opens on your dashboard");
  await clip.hold(1200);
  await clip.tap(payButton(page));
  await expect(page.getByRole("dialog")).toBeVisible();
  await clip.hold(1100);

  await clip.pause();
  await prepareAccount("express");
  await launch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/pay/);
  await page.waitForLoadState("networkidle");
  await clip.resume();
  clip.mark("Express opens on Pay");
  await clip.hold(2000);

  await clip.finish();
});
