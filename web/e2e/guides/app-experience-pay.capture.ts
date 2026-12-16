import { expect, test } from "@playwright/test";

import { addMomoWallet, prepareAccount, resetAccount } from "./account";
import { debugShot, openPay, payButton, relaunch, signInPhoneApp } from "./phone-app";
import { ClipRecorder } from "./recorder";

// Storyboard for the "Want OneLedger to open on Pay?" suggestion clip,
// recorded in the phone app: Classic opens on the dashboard and needs a
// tap on Pay to reach the keypad; Express opens straight on the keypad.
// Under 5 seconds, so it plays once without a pause control (WCAG 2.2.2).

test.setTimeout(150_000);
// A recording either works or needs its storyboard fixed: no retry.
test.describe.configure({ retries: 0 });

test.afterAll(resetAccount);

test("app-experience-pay", async ({ page }) => {
  await prepareAccount("classic");
  await addMomoWallet();
  await signInPhoneApp(page);
  // Warm the keypad screen once, off camera.
  await openPay(page);
  await expect(page.getByRole("textbox", { name: /Receiver/ }).first()).toBeVisible({ timeout: 20_000 });
  await relaunch(page);
  await expect(payButton(page)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(3000);
  await debugShot(page, "classic-home");

  const clip = new ClipRecorder(page, "app-experience-pay");
  await clip.start();
  clip.mark("Classic opens on your dashboard");
  await clip.hold(900);
  await clip.point(payButton(page));
  // Off camera while the keypad screen loads (on the web build its route name flashes as a title).
  await clip.pause();
  await payButton(page).click();
  await expect(page.getByRole("textbox", { name: /Receiver/ }).first()).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(700);
  await clip.resume();
  await clip.hold(1000);

  await clip.pause();
  await prepareAccount("express");
  await relaunch(page);
  try {
    await expect(page).toHaveURL(/pay-new/, { timeout: 30_000 });
    await expect(page.getByRole("textbox", { name: /Receiver/ }).first()).toBeVisible({ timeout: 20_000 });
  } catch (error) {
    await debugShot(page, "express-launch");
    throw error;
  }
  await page.waitForTimeout(800);
  await clip.resume();
  clip.mark("Express opens on Pay");
  await clip.hold(1700);

  await clip.finish();
});
