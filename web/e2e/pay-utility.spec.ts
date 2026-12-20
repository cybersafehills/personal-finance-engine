// Airtime (own and another number) and electricity: the draft resolves the right
// directory code and the review page shows the filled string.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { E2E_USER } from "./test-users";

function admin(): SupabaseClient {
  let url = process.env.E2E_SUPABASE_URL;
  let key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const raw = execFileSync("supabase", ["status", "--output", "json"], {
      encoding: "utf8",
      cwd: path.resolve(__dirname, "..", ".."),
    });
    const status = JSON.parse(raw) as { API_URL?: string; SERVICE_ROLE_KEY?: string };
    url = status.API_URL;
    key = status.SERVICE_ROLE_KEY;
  }
  if (!url || !key) throw new Error("Could not resolve local Supabase credentials");
  assertNotProductionSupabaseUrl(url);
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function activeWorkspaceId(db: SupabaseClient): Promise<string> {
  const { data: user } = await db.auth.admin
    .listUsers()
    .then((r) => ({ data: r.data.users.find((u) => u.email === E2E_USER.email) }));
  const { data } = await db
    .from("workspace_memberships")
    .select("workspace_id")
    .eq("user_id", user!.id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  return data!.workspace_id as string;
}

const ACCOUNT_NAME = "E2E MTN MoMo (utility)";
const METER = "04123456789";
const created: string[] = [];

test.beforeEach(async () => {
  const db = admin();
  const ws = await activeWorkspaceId(db);
  await db.from("accounts").delete().eq("workspace_id", ws).eq("name", ACCOUNT_NAME);
  await db.from("accounts").insert({ workspace_id: ws, name: ACCOUNT_NAME, provider: "mtn_momo", currency: "RWF" });
});

test.afterEach(async () => {
  const db = admin();
  const ws = await activeWorkspaceId(db);
  // Only this spec's own rows: other specs create airtime drafts too.
  if (created.length) await db.from("payment_intents").delete().in("id", created.splice(0));
  await db.from("trusted_recipients").delete().eq("workspace_id", ws).eq("account_reference", METER);
  await db.from("accounts").delete().eq("workspace_id", ws).eq("name", ACCOUNT_NAME);
});

async function setLocalUtilityRelease(enabled: boolean) {
  const { error } = await admin().rpc("set_phone_utility_release", { p_enabled: enabled });
  if (error) throw error;
}

async function prepare(page: Page, amount: string) {
  await page.getByLabel(/^Amount/).fill(amount);
  await page.getByRole("button", { name: "Prepare payment" }).click();
  await expect(page).toHaveURL(/\/pay\/[0-9a-f-]{36}$/);
  created.push(page.url().split("/").pop()!);
}

async function openAirtime(page: Page) {
  await page.goto("/pay/new/buy_airtime");
  await page.getByLabel("Pay from").selectOption({ label: `${ACCOUNT_NAME} · RWF` });
}

async function openElectricity(page: Page) {
  await page.goto("/pay/new/buy_electricity");
  await page.getByLabel("Pay from").selectOption({ label: `${ACCOUNT_NAME} · RWF` });
  const saved = page.getByLabel("Saved meter");
  if (await saved.count()) await saved.selectOption("");
  await page.getByLabel("Meter number").fill(METER);
}

async function expectHeldRoute(page: Page, fixedCode: string) {
  await expect(page.getByText("We don't have a verified USSD route for this payment yet.", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy the details" })).toBeVisible();
  await expect(page.getByText(fixedCode, { exact: true })).toHaveCount(0);
  await expect(page.locator("a[href^='tel:']")).toHaveCount(0);
}

test.describe("utility templates held", () => {
  test.beforeAll(() => setLocalUtilityRelease(false));

  test("airtime for the dialing SIM retains the existing menu", async ({ page }) => {
    await openAirtime(page);
    await prepare(page, "500");
    await expect(page.getByText("*182*2*1#", { exact: true })).toBeVisible();
    await expect(page.getByText("*182*2*1*1*1*500#", { exact: true })).toHaveCount(0);
  });

  test("named airtime has no dial route while its template is held", async ({ page }) => {
    await openAirtime(page);
    await page.getByLabel("Another number").check();
    await page.getByLabel("Receiver's number").fill("0791112222");
    await prepare(page, "700");
    await expectHeldRoute(page, "*182*2*1*1*2*700*0791112222#");
  });

  test("electricity has no dial route while its template is held", async ({ page }) => {
    await openElectricity(page);
    await prepare(page, "1500");
    await expectHeldRoute(page, `*720*1*${METER}*1500#`);
  });
});

test.describe("utility templates released in the isolated test database", () => {
  test.beforeAll(() => setLocalUtilityRelease(true));
  test.afterAll(() => setLocalUtilityRelease(false));

  test("airtime for this phone dials the code for yourself", async ({ page }) => {
    await openAirtime(page);
    await prepare(page, "500");
    await expect(page.getByText("*182*2*1*1*1*500#", { exact: true })).toBeVisible();
  });

  test("airtime for another number puts the amount before their number", async ({ page }) => {
    await openAirtime(page);
    await page.getByLabel("Another number").check();
    await page.getByLabel("Receiver's number").fill("0791112222");
    await prepare(page, "700");
    await expect(page.getByText("*182*2*1*1*2*700*0791112222#", { exact: true })).toBeVisible();
  });

  test("electricity remembers the meter and dials it", async ({ page }) => {
    await openElectricity(page);
    await prepare(page, "1500");
    await expect(page.getByText(`*720*1*${METER}*1500#`, { exact: true })).toBeVisible();

    // Next time it is offered without typing.
    await page.goto("/pay/new/buy_electricity");
    await expect(page.getByLabel("Saved meter")).toContainText(METER);
  });
});
