import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect, prepareButton } from "./fixtures";
import { adminClient, ensureWorkspaceAndAccount } from "./seed";

// The Pay flow as the phone app has it: one tap prepares a payment and, on a
// phone, also opens the dialer - once, and only for a new draft that did not come
// from a link. The review page shows who is being paid and where you are.
//
// Whether a real phone's browser lets a tel: link open after the server has
// answered cannot be seen here. What can be seen is the hand-off being recorded:
// a prepared payment that was dialled reads "Awaiting verification", one that was
// not reads "Draft".

const NUMBER = "0781234577";
const PAYEE = "Dial Test Aline";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36";

let workspaceId = "";

async function intentsFor(number: string): Promise<{ id: string }[]> {
  const { data, error } = await adminClient().from("payment_intents").select("id")
    .eq("workspace_id", workspaceId).eq("recipient_msisdn_normalized", `250${number.slice(1)}`);
  if (error) throw new Error(error.message);
  return data ?? [];
}

async function dialAttempts(number: string): Promise<number> {
  const ids = (await intentsFor(number)).map((i) => i.id);
  if (ids.length === 0) return 0;
  const { count, error } = await adminClient().from("payment_attempts")
    .select("id", { count: "exact", head: true }).in("payment_intent_id", ids).eq("handoff_method", "dialer");
  if (error) throw new Error(error.message);
  return count ?? 0;
}

async function cleanup() {
  const admin = adminClient();
  const ids = (await intentsFor(NUMBER)).map((i) => i.id);
  if (ids.length) {
    // Attempts and events go with their payment (on delete cascade).
    const { error } = await admin.from("payment_intents").delete().in("id", ids);
    if (error) throw new Error(`cleanup failed: ${error.message}`);
  }
}

test.beforeAll(async () => {
  ({ workspaceId } = await ensureWorkspaceAndAccount(adminClient()));
  await cleanup();
});
test.afterAll(cleanup);
test.afterEach(cleanup);

const amount = (page: Page) => page.getByLabel(/^Amount/);

async function fill(page: Page, url = "/pay/new/pay_person") {
  await page.goto(url);
  if (url.includes("?")) await expect(page.getByLabel("Receiver", { exact: true })).not.toHaveValue("");
  else await page.getByLabel("Receiver", { exact: true }).fill(NUMBER);
  await page.getByLabel("Name (optional)").fill(PAYEE);
  await amount(page).fill("5000");
}

test("the button carries the amount, and a quick amount fills it", async ({ page, isMobile }) => {
  await page.goto("/pay/new/pay_person");
  await page.getByRole("group", { name: "Quick amounts" }).getByRole("button", { name: "2,000" }).click();
  await expect(amount(page)).toHaveValue("2000");
  const label = isMobile ? "Prepare and dial" : "Prepare payment";
  await expect(page.getByRole("button", { name: `${label} · 2,000 RWF` })).toBeVisible();
});

test("a computer prepares a draft and never dials", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop layout");
  await fill(page);
  await prepareButton(page).click();
  await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  expect(await dialAttempts(NUMBER)).toBe(0);
});

test.describe("on a phone", () => {
  test.use({ userAgent: ANDROID, viewport: { width: 390, height: 844 } });

  test("one tap prepares and dials once; the review page shows who and where you are", async ({ page }) => {
    await fill(page);
    await expect(page.getByRole("button", { name: "Prepare and dial · 5,000 RWF" })).toBeVisible();
    await page.getByRole("button", { name: /^Prepare and dial/ }).click();
    await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);

    // It was handed to the dialer: awaiting verification, step 3 of 3, never a tick.
    await expect(page.getByText("Awaiting verification", { exact: true })).toBeVisible();
    await expect(page.getByRole("list", { name: "Step 3 of 3: Confirm" })).toBeVisible();
    await expect(page.getByText(PAYEE, { exact: true })).toBeVisible();
    await expect(page.getByText("078 123 4577")).toBeVisible();
    await expect(page.getByText("Verified", { exact: true })).toHaveCount(0);
    expect(await dialAttempts(NUMBER)).toBe(1);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });

  test("a second press of the same payment never dials again", async ({ page }) => {
    await fill(page);
    // Two submits in the same instant, as a double tap can produce.
    await page.getByLabel("Receiver", { exact: true }).evaluate((el) => {
      const form = el.closest("form")!;
      form.requestSubmit();
      form.requestSubmit();
    });
    await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
    await page.waitForLoadState("networkidle");
    expect((await intentsFor(NUMBER)).length).toBe(1);
    expect(await dialAttempts(NUMBER)).toBe(1);
  });

  test("a receiver that came from a link is prepared but not dialled", async ({ page }) => {
    await fill(page, `/pay/new/pay_person?msisdn=${NUMBER}&name=${encodeURIComponent(PAYEE)}`);
    await expect(page.getByText(/Filled in from a link/)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Prepare payment/ })).toBeVisible();
    await prepareButton(page).click();
    await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
    await expect(page.getByText("Draft", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open phone dialer" })).toBeVisible();
    expect(await dialAttempts(NUMBER)).toBe(0);
  });
});
