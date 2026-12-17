import { expect, test } from "@playwright/test";

import { addMomoWallet, prepareAccount, resetAccount } from "./account";
import { debugShot, openPay, signInPhoneApp } from "./phone-app";
import { ClipRecorder } from "./recorder";

// Storyboard for a how-to guide in the phone app: paying with a merchant
// code on the keypad Pay screen. Type the code in the Receiver box, enter
// the amount, then the Pay button. The clip only points at Pay: nothing
// is prepared or dialled.

test.setTimeout(150_000);
// A recording either works or needs its storyboard fixed: no retry.
test.describe.configure({ retries: 0 });

test.afterAll(resetAccount);

test("pay-merchant-code", async ({ page }) => {
  await prepareAccount("classic");
  await addMomoWallet();
  await signInPhoneApp(page);
  await openPay(page);
  const receiver = page.getByRole("textbox", { name: /Receiver/ }).first();
  try {
    await expect(receiver).toBeVisible({ timeout: 20_000 });
  } catch (error) {
    await debugShot(page, "keypad");
    throw error;
  }
  await page.waitForTimeout(1500);
  const key = (k: string) => page.getByRole("button", { name: k, exact: true });

  const clip = new ClipRecorder(page, "pay-merchant-code");
  await clip.start();
  clip.mark("Type the merchant code");
  await clip.tap(receiver);
  for (const d of "123456") {
    await key(d).click();
    await page.waitForTimeout(110);
  }
  await clip.hold(300);
  clip.mark("Enter the amount");
  await clip.tap(page.getByRole("textbox", { name: "Amount (RWF)" }));
  for (const d of "2000") {
    await key(d).click();
    await page.waitForTimeout(120);
  }
  await clip.hold(300);
  clip.mark("Check, then tap Pay");
  await clip.point(page.getByRole("button", { name: /^Pay\b/ }).last());
  await clip.hold(1200);
  await debugShot(page, "merchant-end");

  await clip.finish();
});
