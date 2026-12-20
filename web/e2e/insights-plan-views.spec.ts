import AxeBuilder from "@axe-core/playwright";
import { type Page, request as playwrightRequest } from "@playwright/test";
import { expect, test } from "./fixtures";
import { adminClient, cleanupSeededTransactions, ensureWorkspaceAndAccount, seedTransaction, testUserId } from "./seed";
import { E2E_USER } from "./test-users";

// "All wallets together" (/insights/wallets) and "Business cash flow" (/insights/business), against a
// closed, long-past month with hand-computed totals.

const TAG = "plan-views";
const PERIOD = "period=custom&from=2023-05-01&to=2023-05-31";
const at = (day: string) => `2023-05-${day}T09:00:00.000Z`;
let organisationId = "", shopId = "";

test.beforeAll(async () => {
  const admin = adminClient();
  await cleanupSeededTransactions(TAG);
  await ensureWorkspaceAndAccount(admin);
  await seedTransaction({ tag: TAG, direction: "in", transactionType: "money_received", amountRwf: 60000, category: "Salary", occurredAt: at("03") });
  await seedTransaction({ tag: TAG, amountRwf: 22000, feeRwf: 100, category: "Plan Food", occurredAt: at("04") });

  // An organisation owned by the same person, with two wallets: one has recorded balances.
  const userId = await testUserId(admin);
  const org = await admin.from("workspaces").insert({ name: "Plan Views Shop", kind: "organization" }).select("id").single();
  if (org.error) throw new Error(org.error.message);
  organisationId = org.data.id;
  const member = await admin.from("workspace_memberships").insert({ workspace_id: organisationId, user_id: userId, role: "owner", status: "active" });
  if (member.error) throw new Error(member.error.message);
  const wallets = await admin.from("accounts").insert([
    { name: "Shop till", provider: "mtn_momo", currency: "RWF", workspace_id: organisationId, is_active: true },
    { name: "Shop spare", provider: "mtn_momo", currency: "RWF", workspace_id: organisationId, is_active: true },
  ]).select("id,name");
  if (wallets.error) throw new Error(wallets.error.message);
  shopId = wallets.data.find((w) => w.name === "Shop till")!.id;
  const row = (direction: "in" | "out", amount: number, category: string, occurredAt: string, after: number) => ({
    account_id: shopId, workspace_id: organisationId, source: "manual", transaction_type: direction === "in" ? "money_received" : "merchant_payment",
    direction, status: "success", currency: "RWF", amount_rwf: amount, fee_rwf: 0, principal_effect_rwf: direction === "in" ? amount : -amount,
    fee_effect_rwf: 0, settlement_state: "settled", affects_balance: true, effect_reason: "manual_entry", counterparty_name: "Shop",
    occurred_at: occurredAt, category, category_source: "manual", balance_after_rwf: after, parser_version: `e2e-seed:${TAG}`,
  });
  const rows = await admin.from("transactions").insert([
    row("in", 10000, "Sales", "2023-04-10T09:00:00.000Z", 10000),
    row("in", 90000, "Sales", at("05"), 100000),
    row("out", 31000, "Stock", at("09"), 69000),
  ]);
  if (rows.error) throw new Error(rows.error.message);
});

test.afterAll(async () => {
  const admin = adminClient();
  await cleanupSeededTransactions(TAG);
  if (!organisationId) return;
  // A leftover Space would be picked up by other specs, so a failed delete must be loud.
  for (const table of ["transactions", "accounts"]) {
    const { error } = await admin.from(table).delete().eq("workspace_id", organisationId);
    if (error) throw new Error(`${table}: ${error.message}`);
  }
  const { error } = await admin.from("workspaces").delete().eq("id", organisationId);
  if (error) throw new Error(`workspaces: ${error.message}`);
});

async function useShop(page: Page, baseURL: string | undefined) {
  await page.context().addCookies([{ name: "active_workspace_id", value: organisationId, url: baseURL! }]);
}
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious, JSON.stringify(serious, null, 2)).toEqual([]);
}

test("all wallets together adds up the month and compares it", async ({ page }) => {
  await page.goto(`/insights/wallets?${PERIOD}`);
  await expect(page.getByRole("heading", { name: "All wallets together", level: 1 })).toBeVisible();
  const rwf = page.getByRole("region", { name: "RWF, all wallets" });
  await expect(rwf.getByText("60,000 RWF").first()).toBeVisible();
  await expect(rwf.getByText("22,100 RWF").first()).toBeVisible();
  await expect(rwf.getByText("+37,900 RWF").first()).toBeVisible();
  await expectAccessible(page);
});

test("a personal Space has no business cash flow", async ({ page }) => {
  await page.goto(`/insights/business?${PERIOD}`);
  await expect(page.getByText("We couldn't find that.")).toBeVisible();
  expect((await page.request.get(`/insights/business/export?${PERIOD}`)).status()).toBe(404);
});

test("business cash flow shows sources, spending and balances, and downloads", async ({ page, baseURL }) => {
  await useShop(page, baseURL);
  await page.goto("/insights");
  await expect(page.getByRole("link", { name: "Business cash flow" })).toBeVisible();

  await page.goto(`/insights/business?${PERIOD}`);
  const rwf = page.getByRole("region", { name: "RWF cash flow" });
  await expect(rwf.getByText("+59,000 RWF").first()).toBeVisible();
  await expect(rwf.getByRole("listitem").filter({ hasText: "Sales" })).toContainText("90,000 RWF");
  await expect(rwf.getByRole("listitem").filter({ hasText: "Stock" })).toContainText("100.0%");
  await expect(rwf.getByText(/Balance at the start of the period/)).toContainText("10,000 RWF");
  await expect(rwf.getByText(/Balance at the start of the period/)).toContainText("69,000 RWF");
  await expectAccessible(page);

  const csv = await page.request.get(`/insights/business/export?${PERIOD}`);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain('"Summary","Net","RWF",59000,10000');
});

test("both pages are accessible at phone width", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await useShop(page, baseURL);
  await page.goto(`/insights/business?${PERIOD}`);
  await expect(page.getByRole("region", { name: "RWF cash flow" })).toBeVisible();
  await expectAccessible(page);
  await page.goto(`/insights/wallets?${PERIOD}`);
  await expect(page.getByRole("region", { name: "RWF, all wallets" })).toBeVisible();
  await expectAccessible(page);
});

test("the app's routes answer the same totals with a bearer token, per Space", async ({ baseURL }) => {
  // No cookies: only the token can authorise the call.
  const api = await playwrightRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const signIn = await api.post("/api/mobile/auth/sign-in", { data: { email: E2E_USER.email, password: E2E_USER.password } });
  const authorization = `Bearer ${(await signIn.json()).access_token}`;
  const range = "from=2023-04-30T22:00:00.000Z&to=2023-05-31T22:00:00.000Z&period=custom";
  const shop = { authorization, "x-workspace-id": organisationId };

  const business = await api.get(`/api/mobile/insights/business?${range}`, { headers: shop });
  expect(business.status()).toBe(200);
  const body = await business.json();
  expect(body.workspace_id).toBe(organisationId);
  expect(body.currencies[0]).toMatchObject({
    money_in_minor: "90000", money_out_minor: "31000", net_minor: "59000",
    balances: { opening_minor: "10000", closing_minor: "69000", wallets_counted: 1, left_out: ["Shop spare"] },
  });

  const wallets = await api.get(`/api/mobile/insights/wallets?${range}`, { headers: shop });
  expect((await wallets.json()).currencies[0]).toMatchObject({ currency: "RWF", net_minor: "59000" });

  // A personal Space has no business view, and nothing answers without a token.
  expect((await api.get(`/api/mobile/insights/business?${range}`, { headers: { authorization } })).status()).toBe(404);
  expect((await api.get(`/api/mobile/insights/wallets?${range}`)).status()).toBe(401);
  await api.dispose();
});
