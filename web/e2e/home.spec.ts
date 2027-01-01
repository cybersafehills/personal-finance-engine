import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import {
  adminClient,
  cleanupSeededTransactions,
  ensureWorkspaceAndAccount,
  kigaliNow,
  seedTransaction,
  testUserId,
} from "./seed";

// Home as it mirrors the mobile app: quick transfer, three recent rows,
// budget ring and forecast, monthly-report banner, spending breakdown and cash
// flow, plus the /cash-flow page. Needs INSIGHTS_CENTER_ENABLED,
// BALANCE_PROVENANCE_ENABLED and FINANCIAL_STATEMENTS_ENABLED
// (playwright.config).

const TAG = "home-parity";
const SAVED = "Home Saved Payee";
const BUDGET = "Home e2e budget";
const REPORT_REFERENCE = "OL-ST-20260101-H0MEE2";

let ownsBudget = false;

const day = (d: Date) => d.toISOString().slice(0, 10);

test.beforeAll(async () => {
  const admin = adminClient();
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);
  await cleanupSeededTransactions(TAG);
  await admin.from("trusted_recipients").delete().eq("display_name", SAVED);
  await admin.from("budgets").delete().eq("name", BUDGET);

  // A ready, one-month statement generated just now: the report banner's case.
  await admin.from("statements").delete().eq("statement_id", REPORT_REFERENCE);
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const { error: statementError } = await admin.from("statements").insert({
    statement_id: REPORT_REFERENCE, workspace_id: workspaceId, status: "ready",
    scope: "all_accounts", period_start: ago(31), period_end: ago(1),
    timezone: "Africa/Kigali", generated_at: new Date().toISOString(),
  });
  if (statementError) throw new Error(`could not create the e2e statement: ${statementError.message}`);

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
  const now = kigaliNow();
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
  await admin.from("statements").delete().eq("statement_id", REPORT_REFERENCE);
});

const forecastCard = (page: Page) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: "Budget forecast" }) });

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
    await expect(page.getByRole("heading", { name: "Budget forecast" })).toBeVisible();
    await expect(page.getByRole("link", { name: /See your monthly report for/ })).toBeVisible();
    if (ownsBudget) {
      await expect(page.getByRole("link", { name: /^Budget, Home e2e budget\. \d+% used\./ }).first())
        .toBeVisible();
      const forecast = forecastCard(page);
      await expect(forecast.getByText("Projected at period end")).toBeVisible();
      await expect(forecast.getByRole("progressbar", { name: "Budget used" })).toBeVisible();
    }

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
  await expect(page.getByText("MTN number", { exact: true })).toBeVisible();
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

test("the monthly report banner opens that report and then stays away", async ({ page }) => {
  await page.goto("/");
  const banner = page.getByRole("link", { name: /See your monthly report for/ });
  await banner.click();
  await expect(page).toHaveURL(/\/reports\/statements\/[0-9a-f-]{36}$/);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Recent transactions" })).toBeVisible();
  await expect(banner).toHaveCount(0);
});

test("hiding the balance also takes the percent off the budget ring", async ({ page }) => {
  test.skip(!ownsBudget, "another spec holds the active budget");
  await page.goto("/");
  const withPercent = page.getByRole("link", { name: /^Budget, Home e2e budget\. \d+% used/ });
  await expect(withPercent.first()).toBeVisible();
  await page.getByRole("button", { name: "Hide current balance" }).first().click();
  try {
    await expect(withPercent).toHaveCount(0);
    await expect(page.getByRole("link", { name: /^Budget, Home e2e budget\./ }).first()).toBeVisible();
  } finally {
    const show = page.getByRole("button", { name: "Show current balance" }).first();
    await expect(show).toBeEnabled(); // waits for the first save to finish
    await show.click();
    await expect(withPercent.first()).toBeVisible();
  }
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
      await expect(page.locator("main")).not.toContainText(/RWF\s?-?\d|\d%/);
      // Names read aloud must not carry what the screen hides.
      await expect(page.getByRole("link", { name: /\d% used|RWF\s?-?\d/ })).toHaveCount(0);
      await expect(page.getByRole("progressbar", { name: "Budget used" })).toHaveCount(0);
    }
  } finally {
    await setPrivacy(false);
  }
});
