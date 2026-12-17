import fs from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

import { E2E_USER } from "../test-users";
import { CAPTURE_ROOT } from "./recorder";

// The phone app (oneledger-mobile) running in a browser through Expo's web
// export, signed in as the shared e2e user against the disposable local
// stack. Only for recording guide clips: the web build is a development
// preview (see oneledger-mobile/src/lib/device-store.ts), never shipped.

/** Where the record-guide-clips workflow serves the phone app's web export. */
export const PHONE_APP_URL = process.env.GUIDE_PHONE_APP_URL ?? "http://127.0.0.1:3430";
/** The web server the phone app talks to (EXPO_PUBLIC_API_BASE_URL in the workflow). */
export const PHONE_API_URL = process.env.GUIDE_PHONE_API_URL ?? "http://127.0.0.1:3422";

/** Saves a screenshot next to the captures, so a failed run shows where it stopped. */
export async function debugShot(page: Page, name: string) {
  const dir = path.join(CAPTURE_ROOT, "_debug");
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) }).catch(() => undefined);
}

/**
 * The native app calls the web API without CORS; a browser needs it. This
 * answers the preflight and adds the header, for this recording only.
 */
async function allowApiFromPhoneApp(page: Page) {
  const origin = new URL(PHONE_APP_URL).origin;
  const cors = {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  };
  await page.context().route(`${PHONE_API_URL}/**`, async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: cors });
      return;
    }
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), ...cors } });
  });
}

/** Opens the phone app and signs in; leaves it on Home. */
export async function signInPhoneApp(page: Page) {
  await allowApiFromPhoneApp(page);
  await page.goto(PHONE_APP_URL);
  try {
    await page.getByRole("button", { name: "I already have an account" }).first().click({ timeout: 20_000 });
    await page.getByRole("textbox", { name: "Email" }).fill(E2E_USER.email);
    await page.getByRole("textbox", { name: "Password" }).fill(E2E_USER.password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).not.toHaveURL(/sign-in/, { timeout: 20_000 });
    await expect(payButton(page)).toBeVisible({ timeout: 30_000 });
  } catch (error) {
    await debugShot(page, "sign-in");
    throw error;
  }
  await page.waitForTimeout(1500);
  await dismissFirstRunOffers(page);
  await debugShot(page, "after-sign-in");
}

/**
 * A first sign-in on a new device offers the welcome tour (and can offer a
 * partner sheet); "Not now" closes either. A clip never shows them.
 */
export async function dismissFirstRunOffers(page: Page) {
  for (let i = 0; i < 4; i++) {
    const notNow = page.getByRole("button", { name: /^(Not now|Maybe later|No thanks)$/ }).first();
    if (!(await notNow.isVisible().catch(() => false))) {
      await page.waitForTimeout(800);
      if (!(await notNow.isVisible().catch(() => false))) return;
    }
    await notNow.click({ timeout: 5_000 }).catch(() => undefined);
    await page.waitForTimeout(700);
  }
}

/** Taps the Pay button, with a screenshot if something covers it. */
export async function openPay(page: Page) {
  try {
    await payButton(page).click({ timeout: 15_000 });
  } catch (error) {
    await debugShot(page, "pay-covered");
    throw error;
  }
}

/** The floating Pay button (oneledger-mobile/src/components/shell/PayTabButton.tsx). */
export function payButton(page: Page) {
  return page.getByRole("button", { name: "Pay", exact: true }).first();
}

/** A fresh launch: a reload is a new app process, so the start screen is decided again. */
export async function relaunch(page: Page) {
  await page.goto(PHONE_APP_URL);
  await dismissFirstRunOffers(page);
}
