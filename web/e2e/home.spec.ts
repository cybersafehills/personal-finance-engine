import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import {
  adminClient,
  cleanupSeededTransactions,
  ensureWorkspaceAndAccount,
  seedTransaction,
  testUserId,
} from "./seed";

// Home as it mirrors the mobile app: quick transfer, three recent rows,
// budget, spending breakdown and cash flow, plus the /cash-flow page. Needs
// INSIGHTS_CENTER_ENABLED and BALANCE_PROVENANCE_ENABLED (playwright.config).

const TAG = "home-parity";
const SAVED = "Home Saved Payee";
const BUDGET = "Home e2e budget";

let ownsBudget = false;

const day = (d: Date) => d.toISOString().slice(0, 10);

test.beforeAll(async () => {
  const admin = adminClient();
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);
  await cleanupSeededTransactions(TAG);
  await admin.from("trusted_recipients").delete().eq("display_name", SAVED);
  await admin.from("budgets").delete().eq("name", BUDGET);

  const soon = (secondsAgo: number) => new Date(Date.now() - secondsAgo * 1000).toISOString();
  await seedTransaction({
    tag: TAG, counterpartyName: "Home Employer", transactionType: "money_received",
    direction: "in", amountRwf: 90000, occurredAt: soon(40),
  });
  await seedTransaction({
    tag: TAG, counterpartyName: "Home Cash Agent", transactionType: "cash_withdrawal",
    direction: "out", amountRwf: 30000, occurredAt: soon(30),
  });
  await seedTransaction({
    tag: TAG, counterpartyName: "Home Grocer", transactionType: "merchant_payment",
    counterpartyReference: "445566", direction: "out", amountRwf: 12000,
    category: "Home Food", occurredAt: soon(20),
  });
  await seedTransaction({
    tag: TAG, counterpartyName: "Home Friend", transactionType: "send_money",
    counterpartyReference: "0781234599", direction: "out", amountRwf: 7000,
    category: "Home Family", occurredAt: soon(10),
  });

  const { error } = await admin.from("trusted_recipients").insert({
    workspace_id: workspaceId, created_by: await testUserId(admin), display_name: SAVED,
    kind: "phone", normalized_msisdn: "250788000111", msisdn_display: "0788000111",
  });
  if (error) throw new Error(`could not save the e2e recipient: ${error.message}`);

  const { data: active } = await admin.from("budgets").select("id")
    .eq("workspace_id", workspaceId).eq("currency", "RWF").eq("status", "active")
    .limit(1).maybeSingle();
  if (active) return; // another spec holds the single active slot
  const now = new Date();
  const { data: budget, error: budgetError } = await admin.from("budgets").insert({
    workspace_id: workspaceId, name: BUDGET, currency: "RWF",
    period_start: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))),
    period_end: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0))),
    income_amount_minor: 1_000_000, normalized_monthly_income_minor: 1_000_000, normalized_annual_income_minor: 12_000_000,
    income_frequency: "monthly",
  }).select("id").single();
  if (budgetError) throw new Error(`could not create the e2e budget: ${budgetError.message}`);
  const { error: allocationError } = await admin.from("budget_allocations").insert(
    ([["ESSENTIALS", 50], ["INVESTING", 15], ["EMERGENCY", 5], ["WANTS", 30]] as const).map(
      ([type, pct], i) => ({
        budget_id: budget.id, workspace_id: workspaceId, allocation_type: type,
        percentage: pct, target_amount_minor: 10_000 * pct, sort_order: i,
      }),
    ),
  );
  if (allocationError) throw new Error(`could not create allocations: ${allocationError.message}`);
  const { error: activateError } = await admin.from("budgets")
    .update({ status: "active", activated_at: new Date().toISOString() }).eq("id", budget.id);
  if (activateError) throw new Error(`could not activate the e2e budget: ${activateError.message}`);
  ownsBudget = true;
});

test.afterAll(async () => {
  const admin = adminClient();
  await cleanupSeededTransactions(TAG);
  await admin.from("trusted_recipients").delete().eq("display_name", SAVED);
  await admin.from("budgets").delete().eq("name", BUDGET);
});

for (const width of [390, 1280]) {
  test(`Home shows its sections and is accessible at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Quick transfer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Spending breakdown · this month" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Cash flow · 6 months" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Your wallets" })).toBeVisible();
    // The three newest rows only: the oldest of the four seeded ones is absent.
    const recent = page.locator("section").filter({
      has: page.getByRole("heading", { name: "Recent transactions" }),
    });
    await expect(recent.getByText("Home Friend")).toBeVisible();
    await expect(recent.getByText("Home Employer")).toHaveCount(0);
    if (ownsBudget) await expect(page.getByText("Budget status")).toBeVisible();

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
}

test("a spending row opens this month's rows behind it, including Cash out", async ({ page }) => {
  await page.goto("/");
  const spending = page.locator("section").filter({
    has: page.getByRole("heading", { name: "Spending breakdown · this month" }),
  });
  await spending.getByRole("link", { name: /Cash out/ }).click();
  await expect(page).toHaveURL(/\/insights\/transactions\?.*kind=category/);
  await expect(page.getByText("Home Cash Agent")).toBeVisible();
});

test("quick transfer fills in a past payee without putting the number in the link", async ({ page }) => {
  await page.goto("/");
  const tile = page.getByRole("link", { name: "Pay Home Friend" });
  expect(await tile.getAttribute("href")).toMatch(/^\/pay\/new\/pay_person\?from=[0-9a-f-]{36}$/);
  await tile.click();
  await expect(page.locator('input[value="078 123 4599"]')).toHaveCount(1);
  await expect(page.getByText(/Reads as 250781234599/)).toBeVisible();
});

test("quick transfer opens a saved recipient", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: `Pay ${SAVED}` }).click();
  await expect(page).toHaveURL(/\/pay\/new\/pay_person\?recipient=/);
  await expect(page.locator("select").filter({ hasText: SAVED }).locator("option:checked"))
    .toContainText(SAVED);
});

test("Cash flow changes period and rejects reversed dates", async ({ page }) => {
  await page.goto("/cash-flow");
  await page.getByRole("link", { name: "3 months" }).click();
  await expect(page.getByRole("link", { name: "3 months" })).toHaveAttribute("aria-current", "page");
  await page.goto("/cash-flow?from=2026-01-10&to=2026-01-01");
  await expect(page.getByText("Enter a start date on or before the end date.")).toBeVisible();
});

test("full privacy mode leaves no amount or share on Home or Cash flow", async ({ page }) => {
  // Set through the settings screen: only a signed-in user may write this
  // preference (the service role has no grant on ui_preferences).
  const setPrivacy = async (on: boolean) => {
    await page.goto("/settings/privacy");
    const checkbox = page.getByRole("checkbox", { name: /Full financial privacy mode/ });
    if ((await checkbox.isChecked()) === on) return;
    await checkbox.click();
    await expect(page.getByText("Saved")).toBeVisible();
  };
  await setPrivacy(true);
  try {
    for (const url of ["/", "/cash-flow"]) {
      await page.goto(url);
      await expect(page.getByText("Amounts hidden").first()).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/\d[\d,]*\s?RWF|\d+\.\d%/);
      await expect(page.locator("main table")).toHaveCount(0);
    }
  } finally {
    await setPrivacy(false);
  }
});
