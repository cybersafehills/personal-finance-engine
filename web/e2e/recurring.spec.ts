import { expect, test, type Page } from "@playwright/test";

import { adminClient, ensureWorkspaceAndAccount, seedTransaction } from "./seed";

// Recurring payments end to end, on a local Supabase with RECURRING_PAYMENTS_ENABLED=true and
// ASSISTED_PAY_ENABLED=true for the web server: add, Paid, Skip, edit, pause and resume,
// "Don't remind me", "Make this repeat", a payment that arrives and settles it, "That wasn't
// it", the reminder sweep (cron route) and withdrawing its alert, and delete. Skipped unless
// RECURRING_E2E=1, because the suite's main web server doesn't turn the feature on.
const CRON_SECRET = process.env.REPORT_CRON_SECRET ?? "e2e-bills-cron-secret";

test.skip(process.env.RECURRING_E2E !== "1", "needs RECURRING_PAYMENTS_ENABLED=true on the web server (set RECURRING_E2E=1)");
test.describe.configure({ mode: "serial" });

const admin = adminClient();
let workspaceId = "";
let accountId = "";

/** Kigali's date, n days from now, YYYY-MM-DD. */
function kigaliDay(n = 0): string {
  return new Date(Date.now() + 2 * 3600_000 + n * 86_400_000).toISOString().slice(0, 10);
}

async function rowByName(name: string) {
  const { data, error } = await admin.from("recurring_payments").select("*")
    .eq("workspace_id", workspaceId).eq("name", name).maybeSingle();
  if (error) throw error;
  return data as Record<string, unknown> | null;
}

/** A link on the empty page, a button once something is listed. */
async function openAdd(page: Page) {
  const name = "Add a recurring payment";
  await page.getByRole("link", { name }).or(page.getByRole("button", { name })).first().click();
}

function card(page: Page, name: string) {
  return page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
}

test.beforeAll(async () => {
  ({ workspaceId, accountId } = await ensureWorkspaceAndAccount(admin));
  await admin.from("recurring_payments").delete().eq("workspace_id", workspaceId);
});

test("adds a recurring payment, marks it paid, skips one, edits, pauses and resumes it", async ({ page }) => {
  await page.goto("/recurring");
  await expect(page.getByRole("heading", { name: "Recurring payments" })).toBeVisible();
  await openAdd(page);
  await page.getByLabel("Name").fill("Rent");
  await page.getByLabel("Amount (RWF)").fill("150,000");
  await page.getByLabel("First date").fill(kigaliDay(0));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(card(page, "Rent")).toBeVisible();
  await expect(card(page, "Rent")).toContainText("Due today");

  const added = await rowByName("Rent");
  expect(added).toMatchObject({ amount_minor: 150000, next_due_date: kigaliDay(0), status: "active", reminder_days_before: 1 });

  await card(page, "Rent").getByRole("button", { name: "Paid" }).click();
  await expect.poll(async () => (await rowByName("Rent"))?.last_settled_action).toBe("paid");
  const paid = await rowByName("Rent");
  expect(paid?.last_settled_on).toBe(kigaliDay(0));
  expect(String(paid?.next_due_date) > kigaliDay(0)).toBe(true);
  expect(paid?.last_settled_by).toBe("person");

  await card(page, "Rent").getByRole("button", { name: "Skip this one" }).click();
  await expect.poll(async () => (await rowByName("Rent"))?.last_settled_action).toBe("skipped");
  expect(String((await rowByName("Rent"))?.next_due_date) > String(paid?.next_due_date)).toBe(true);

  await card(page, "Rent").getByRole("button", { name: /^Edit/ }).click();
  await page.getByLabel("Amount (RWF)").fill("160000");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect.poll(async () => (await rowByName("Rent"))?.amount_minor).toBe(160000);

  await card(page, "Rent").getByRole("button", { name: "Pause" }).click();
  await expect.poll(async () => (await rowByName("Rent"))?.status).toBe("paused");
  await expect(page.getByRole("region", { name: "Paused" })).toContainText("Rent");
  await card(page, "Rent").getByRole("button", { name: "Resume" }).click();
  await expect.poll(async () => (await rowByName("Rent"))?.status).toBe("active");
});

test("saves \"Don't remind me\" and the sweep then leaves it alone", async ({ page, request }) => {
  await page.goto("/recurring");
  await openAdd(page);
  await page.getByLabel("Name").fill("Gym");
  await page.getByLabel("Amount (RWF)").fill("20000");
  await page.getByLabel("First date").fill(kigaliDay(1));
  await page.getByLabel("Remind me").selectOption({ label: "Don't remind me" });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await rowByName("Gym"))?.id).toBeTruthy();
  expect((await rowByName("Gym"))?.reminder_days_before).toBeNull();

  // A second one due tomorrow that does want a reminder.
  await openAdd(page);
  await page.getByLabel("Name").fill("School fees");
  await page.getByLabel("Amount (RWF)").fill("90000");
  await page.getByLabel("First date").fill(kigaliDay(1));
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await rowByName("School fees"))?.id).toBeTruthy();

  const refused = await request.post("/api/cron/recurring-reminders");
  expect(refused.status()).toBe(401);
  const sweep = await request.post("/api/cron/recurring-reminders", { headers: { "x-report-cron-secret": CRON_SECRET } });
  expect(sweep.status()).toBe(200);
  const result = await sweep.json() as { sent?: number };
  expect(result.sent ?? 0).toBeGreaterThanOrEqual(1);

  const school = await rowByName("School fees");
  const gym = await rowByName("Gym");
  const alerts = async (id: unknown) => (await admin.from("notifications").select("id, title")
    .eq("resource_type", "recurring_payment").eq("resource_id", id)).data ?? [];
  expect((await alerts(school?.id)).map((a) => a.title)).toEqual(["School fees is due tomorrow"]);
  expect(await alerts(gym?.id)).toEqual([]);

  // Calling it again sends nothing twice.
  const again = await request.post("/api/cron/recurring-reminders", { headers: { "x-report-cron-secret": CRON_SECRET } });
  expect(((await again.json()) as { sent?: number }).sent).toBe(0);

  // Paid: the alert leaves the inbox.
  await page.reload();
  await card(page, "School fees").getByRole("button", { name: "Paid" }).click();
  await expect.poll(async () => (await alerts(school?.id)).length).toBe(0);
});

test("\"Make this repeat\", a payment that arrives settles it, and \"That wasn't it\" undoes that", async ({ page }) => {
  const day = 86_400_000;
  // Paid a month ago; the next one is due today.
  const monthAgo = new Date(Date.now() - 2 * 3600_000);
  monthAgo.setUTCMonth(monthAgo.getUTCMonth() - 1);
  const source = await seedTransaction({
    amountRwf: 30000, counterpartyName: "Cleaner Ltd", counterpartyReference: "250788123456",
    transactionType: "send_money", occurredAt: monthAgo.toISOString(),
  });
  await page.goto(`/transactions/${source}`);
  await page.getByRole("link", { name: "Make this repeat" }).click();
  await expect(page.getByText(/Made from your payment to Cleaner Ltd/)).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect.poll(async () => (await rowByName("Cleaner Ltd"))?.source_transaction_id).toBe(source);
  const made = await rowByName("Cleaner Ltd");
  expect(made).toMatchObject({ amount_minor: 30000, account_id: accountId });
  const due = String(made?.next_due_date);

  // The same payment arrives by SMS, the same day: it settles the due date by itself.
  const arrived = await seedTransaction({
    amountRwf: 30000, counterpartyName: "Cleaner Ltd", counterpartyReference: "250788123456",
    transactionType: "send_money", occurredAt: new Date(Date.parse(`${due}T08:00:00+02:00`) + 0 * day).toISOString(),
  });
  await expect.poll(async () => (await rowByName("Cleaner Ltd"))?.last_settled_by).toBe("match");
  expect((await rowByName("Cleaner Ltd"))?.last_settled_transaction_id).toBe(arrived);

  await page.goto("/recurring");
  await expect(card(page, "Cleaner Ltd")).toContainText("a matching payment went out");
  await card(page, "Cleaner Ltd").getByRole("button", { name: /That wasn.t it/ }).click();
  await expect.poll(async () => (await rowByName("Cleaner Ltd"))?.next_due_date).toBe(due);
  expect((await rowByName("Cleaner Ltd"))?.last_settled_on).toBeNull();
});

test("deletes one", async ({ page }) => {
  await page.goto("/recurring");
  await card(page, "Gym").getByRole("button", { name: /^Delete/ }).click();
  await card(page, "Gym").getByRole("button", { name: "Yes, delete" }).click();
  await expect.poll(async () => await rowByName("Gym")).toBeNull();
  await expect(card(page, "Gym")).toHaveCount(0);
});
