import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect, grantClipboard, DESKTOP_LAYOUT, prepareButton } from "./fixtures";
import { adminClient, ensureWorkspaceAndAccount } from "./seed";

// One receiver box for people, banks and merchants. What is in it decides the
// route: a draft (same network, merchant code) or an eKash code with NO draft.

const AIRTEL = "E2E Airtel Money (receiver)";
const MTN = "E2E MTN MoMo (receiver)";
const PAYEE = "Receiver Bank Payee";

let workspaceId = "";

async function cleanup() {
  const admin = adminClient();
  const results = [
    // Drafts first: they point at the accounts.
    await admin.from("payment_intents").delete().eq("workspace_id", workspaceId)
      .or("merchant_code.eq.078053,recipient_name.eq.Airtime Test,billing_reference.eq.ABC123"),
    await admin.from("trusted_recipients").delete().eq("display_name", PAYEE),
    await admin.from("accounts").delete().eq("workspace_id", workspaceId).in("name", [AIRTEL, MTN]),
  ];
  for (const r of results) if (r.error) throw new Error(`cleanup failed: ${r.error.message}`);
}

test.beforeAll(async () => {
  const admin = adminClient();
  ({ workspaceId } = await ensureWorkspaceAndAccount(admin));
  await cleanup();
  const { error } = await admin.from("accounts").insert([
    { workspace_id: workspaceId, name: MTN, provider: "mtn_momo", currency: "RWF" },
    { workspace_id: workspaceId, name: AIRTEL, provider: "airtel_money", currency: "RWF" },
  ]);
  if (error) throw new Error(`could not create e2e accounts: ${error.message}`);
});

test.afterAll(cleanup);

async function drafts(): Promise<number> {
  const { count, error } = await adminClient().from("payment_intents")
    .select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId);
  if (error) throw new Error(error.message);
  return count ?? 0;
}

const box = (page: Page) => page.getByLabel("Receiver", { exact: true });
const amount = (page: Page) => page.getByLabel(/^Amount/);

async function open(page: Page, account = MTN, url = "/pay/new/pay_person") {
  await page.goto(url);
  await page.getByLabel("Pay from").selectOption({ label: `${account} · RWF` });
}

test("an Airtel number from MTN shows the eKash code and creates no draft", async ({ page }) => {
  const before = await drafts();
  await open(page);
  await box(page).fill("0725885223");
  await expect(page.getByText("Airtel number · eKash")).toBeVisible();
  await expect(page.getByLabel("Note (optional)")).toHaveCount(0);
  await amount(page).fill("5000");
  await page.getByRole("button", { name: "Show eKash code" }).click();
  const code = page.getByRole("region", { name: "Your eKash code" });
  await expect(code.getByText("*182*1*2*0725885223*5000#")).toBeVisible();
  await expect(page).toHaveURL(/\/pay\/new\/pay_person$/);

  // A different amount is a different code: the old one goes.
  await amount(page).fill("6000");
  await expect(code).toHaveCount(0);
  expect(await drafts()).toBe(before);
});

test("on a computer the code is copied, the amount clears and paying twice is warned", async ({
  page, context, browserName, isMobile,
}) => {
  test.skip(isMobile, DESKTOP_LAYOUT);
  await grantClipboard(context, browserName);
  await open(page);
  await box(page).fill("000123456789");
  await expect(page.getByText("Bank account · eKash")).toBeVisible();
  await amount(page).fill("25,000");
  await page.getByRole("button", { name: "Show eKash code" }).click();
  const code = page.getByRole("region", { name: "Your eKash code" });
  await expect(code.getByText("*182*1*2*000123456789*25000#")).toBeVisible();
  await expect(code.getByRole("link", { name: "Open phone dialer" })).toHaveCount(0);
  await code.getByRole("button", { name: "Copy code" }).click();
  await expect(code.getByText("Code copied.")).toBeVisible();
  await expect(amount(page)).toHaveValue("");
  await expect(code.getByText(/so you don't pay twice/)).toBeVisible();
  // Another receiver takes the code away.
  await box(page).fill("000123456780");
  await expect(code).toHaveCount(0);
});

test("eKash stops at 10,000,000 RWF", async ({ page }) => {
  await open(page);
  await box(page).fill("0725885223");
  await amount(page).fill("10000001");
  await expect(page.getByText(/eKash sends up to 10,000,000 RWF/)).toBeVisible();
  await page.getByRole("button", { name: "Show eKash code" }).click();
  await expect(page.getByRole("region", { name: "Your eKash code" })).toHaveCount(0);
});

// These come from App content in the platform console, not from the website.
test("the suggested amounts and balance codes are the published ones", async ({ page }) => {
  await open(page);
  await page.getByRole("group", { name: "Quick amounts" }).getByRole("button", { name: "1,500", exact: true }).click();
  await expect(amount(page)).toHaveValue("1500");
  await page.goto("/wallets");
  const wallet = (name: string) => page.locator("section[aria-labelledby^='wallet-']").filter({ has: page.getByRole("heading", { name }) });
  await expect(wallet(MTN).getByText("*182*6*1#")).toBeVisible();
  // No Airtel balance code is published, so none is shown.
  await expect(wallet(AIRTEL)).toBeVisible();
  await expect(wallet(AIRTEL).getByText(/Not sure\? Dial/)).toHaveCount(0);
});

test("an unclear number is asked about before anything is prepared", async ({ page }) => {
  const before = await drafts();
  await open(page);
  await box(page).fill("781234567");
  await amount(page).fill("1000");
  await prepareButton(page).click();
  await expect(page.getByText("Say whether this is a phone number or a bank account.")).toBeVisible();
  expect(await drafts()).toBe(before);
  await page.getByRole("button", { name: "Bank account" }).click();
  await expect(page.getByRole("button", { name: "Show eKash code" })).toBeVisible();
});

test("a short phone-like merchant code needs a second press", async ({ page }) => {
  const before = await drafts();
  await open(page);
  await box(page).fill("078053");
  await expect(page.getByText("If this is a phone number, 4 digits are missing.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Pay a merchant" })).toBeVisible();
  await amount(page).fill("1000");
  await prepareButton(page).click();
  await expect(page.getByText(/Press again to pay merchant code 078053/)).toBeVisible();
  expect(await drafts()).toBe(before);
  await prepareButton(page).click();
  await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
  await expect(page.getByText("*182*8*1*078053*1000#")).toBeVisible();
});

test("from Airtel, a merchant code is blocked and other networks open the Airtel menu", async ({ page }) => {
  await open(page, AIRTEL);
  await box(page).fill("445566");
  await expect(page.getByText(/Merchant codes are paid with MTN MoMo/)).toBeVisible();
  await expect(prepareButton(page)).toBeDisabled();
  await box(page).fill("0781234567");
  await amount(page).fill("2000");
  await page.getByRole("button", { name: "Show Airtel steps" }).click();
  const steps = page.getByRole("region", { name: "Airtel Money steps" });
  await expect(steps.getByText("*500#")).toBeVisible();
  await expect(steps.getByText(/enter 0781234567 and 2,000 RWF/)).toBeVisible();
});

test("a bank account can be saved as a payee and picked again", async ({ page }) => {
  await open(page);
  await box(page).fill("100-22-3344");
  await page.getByLabel("Name (optional)").fill(PAYEE);
  await page.getByRole("checkbox", { name: "Save this payee" }).check();
  await amount(page).fill("1000");
  await page.getByRole("button", { name: "Show eKash code" }).click();
  await expect(page.getByText("Payee saved.")).toBeVisible();
  const { data } = await adminClient().from("trusted_recipients")
    .select("kind, account_reference").eq("display_name", PAYEE).single();
  expect(data).toEqual({ kind: "other", account_reference: "100-22-3344" });

  await open(page);
  await page.getByLabel("Saved payees").selectOption({ label: PAYEE });
  await expect(box(page)).toHaveValue("100-22-3344");
  await expect(page.getByText("Bank account · eKash")).toBeVisible();
  // Already saved: nothing more to save.
  await expect(page.getByRole("checkbox", { name: "Save this payee" })).toHaveCount(0);
});

test("airtime, bills and the other forms still prepare a draft", async ({ page }) => {
  await page.goto("/pay/new/buy_airtime?msisdn=0781234567&name=Airtime%20Test");
  await expect(page.getByLabel("Receiver's number")).toHaveValue("0781234567");
  await expect(page.getByLabel("Receiver's name")).toHaveValue("Airtime Test");
  await amount(page).fill("1000");
  await prepareButton(page).click();
  await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);

  await page.goto("/pay/new/pay_bill?ref=ABC123");
  await expect(page.getByLabel("Biller / account reference")).toHaveValue("ABC123");
  await amount(page).fill("2000");
  await prepareButton(page).click();
  await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
});

test.describe("on a phone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0 Mobile Safari/537.36",
    viewport: { width: 390, height: 844 },
  });

  test("a code from a link is shown first, then offered to the dialer", async ({ page }) => {
    await page.goto("/pay/new/pay_person?msisdn=0725885223&name=From%20Link");
    await page.getByLabel("Pay from").selectOption({ label: `${MTN} · RWF` });
    await expect(page.getByText(/Filled in from a link/)).toBeVisible();
    await expect(page.getByRole("link", { name: "Open phone dialer" })).toHaveCount(0);
    await amount(page).fill("5000");
    await page.getByRole("button", { name: "Show eKash code" }).click();
    const dial = page.getByRole("link", { name: "Open phone dialer" });
    await expect(dial).toHaveAttribute("href", "tel:*182*1*2*0725885223*5000%23");

    // Once dialled, the same payment can't be dialled again from here: the link
    // goes, the amount clears and the warning shows.
    await dial.evaluate((a) => a.addEventListener("click", (e) => e.preventDefault()));
    await dial.click();
    await expect(dial).toHaveCount(0);
    await expect(amount(page)).toHaveValue("");
    await expect(page.getByText(/so you don't pay twice/)).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
});
