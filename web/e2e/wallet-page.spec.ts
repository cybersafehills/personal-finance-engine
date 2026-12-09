import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "./fixtures";
import { adminClient, cleanupSeededTransactions, ensureWorkspaceAndAccount, seedTransaction } from "./seed";

// One wallet's own page (/wallets/[id]) and the goals section on Plan.

const TAG = "wallet-page";
const GOAL = "E2E plan goal";
let accountId: string;
let walletName: string;

test.beforeAll(async () => {
  const admin = adminClient();
  const seeded = await ensureWorkspaceAndAccount(admin);
  accountId = seeded.accountId;
  const { data } = await admin.from("accounts").select("name").eq("id", accountId).single();
  walletName = data!.name as string;
  await cleanupSeededTransactions(TAG, admin);
  await seedTransaction({ tag: TAG, counterpartyName: "Wallet Page Payee", amountRwf: 1200 }, admin);
  await admin.from("financial_goals").delete().eq("workspace_id", seeded.workspaceId).eq("name", GOAL);
  const { error } = await admin.from("financial_goals").insert({
    workspace_id: seeded.workspaceId,
    goal_type: "general_savings",
    name: GOAL,
    currency: "RWF",
    target_amount_minor: 500000,
  });
  if (error) throw new Error(`goal seed failed: ${error.message}`);
});

test.afterAll(async () => {
  const admin = adminClient();
  await cleanupSeededTransactions(TAG, admin);
  await admin.from("financial_goals").delete().eq("name", GOAL);
});

test("a wallet opens from the list and shows its month and activity", async ({ page }) => {
  await page.goto("/wallets");
  // Another spec may have added wallets, so go by this one's own link.
  await page.locator(`a[href="/wallets/${accountId}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`/wallets/${accountId}$`));
  await expect(page.getByRole("heading", { name: walletName, level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This wallet · This month" })).toBeVisible();
  await expect(page.getByText("Wallet Page Payee")).toBeVisible();
});

test("View all lists this wallet's transactions, manual ones included", async ({ page }) => {
  await page.goto(`/wallets/${accountId}`);
  await page.getByRole("link", { name: "View all" }).click();
  await expect(page).toHaveURL(new RegExp(`/transactions\\?wallet=${accountId}$`));
  await expect(page.getByRole("heading", { name: walletName, level: 1 })).toBeVisible();
  await expect(page.getByText("Wallet Page Payee").first()).toBeVisible();
});

test("Add transaction starts on the wallet it was opened from", async ({ page }) => {
  await page.goto(`/wallets/${accountId}`);
  await page.getByRole("link", { name: "Add transaction" }).click();
  await expect(page.locator("select").first()).toHaveValue(accountId);
});

test("an id outside this Space reads as not found", async ({ page }) => {
  await page.goto("/wallets/00000000-0000-4000-8000-000000000000");
  await expect(page.getByText("Wallet not found in this Space")).toBeVisible();
});

for (const width of [1280, 390]) {
  test(`the wallet page has no serious accessibility violations at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/wallets/${accountId}`);
    await expect(page.getByRole("heading", { name: walletName, level: 1 })).toBeVisible();
    const results = await new AxeBuilder({ page }).analyze();
    const seriousOrWorse = results.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(seriousOrWorse, JSON.stringify(seriousOrWorse, null, 2)).toEqual([]);
  });
}

test("Plan shows active goals and the way to the rest", async ({ page }) => {
  await page.goto("/budgets");
  await expect(page.getByRole("heading", { name: "Goals", level: 2 })).toBeVisible();
  await expect(page.getByRole("link", { name: "All goals" })).toHaveAttribute("href", "/budgets/goals");
  await expect(page.getByText(GOAL)).toBeVisible();
});
