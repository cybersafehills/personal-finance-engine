// Number verification, on its own server with the flag on. Pindo is a stand-in
// this spec listens on, so the code is read from what would have been texted.
import { createServer, type Server } from "node:http";
import { request as playwrightRequest, type Page } from "@playwright/test";

import { test, expect } from "./fixtures";
import { adminClient, testUserId } from "./seed";
import { E2E_USER } from "./test-users";

const FIRST = "0788000111";
const SECOND = "0789000222";
const ACCOUNT_NAME = "E2E MTN MoMo (phones)";
const METER = "04555666777";

let gateway: Server;
const texts: { to: string; text: string; sender: string }[] = [];
const intents: string[] = [];

// The second test uses the numbers and account the first leaves, so retry both.
test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  gateway = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      texts.push(JSON.parse(body));
      res.writeHead(201, { "content-type": "application/json" }).end(JSON.stringify({ sms_id: `stand-in-${texts.length}`, status: "sent", total_cost: 10 }));
    });
  });
  await new Promise<void>((done) => gateway.listen(3424, "127.0.0.1", done));

  const db = adminClient();
  const userId = await testUserId(db);
  await db.from("user_phone_numbers").delete().eq("user_id", userId);
  await db.from("phone_verification_codes").delete().eq("user_id", userId);
  await db.from("phone_sms_operations").delete().not("id", "is", null);
  await db.from("phone_sms_checks").delete().not("created_at", "is", null);
  await db.rpc("set_phone_utility_release", { p_enabled: true });
  await db.from("phone_sms_control").update({ enabled: true, max_charge_minor: 10, daily_cap_minor: 1000, consecutive_failures: 0 }).eq("singleton", true);
});

test.afterAll(async () => {
  await new Promise((done) => gateway.close(done));
  const db = adminClient();
  const userId = await testUserId(db);
  if (intents.length) {
    await db.from("payment_events").delete().in("payment_intent_id", intents);
    await db.from("payment_intents").delete().in("id", intents);
  }
  await db.from("trusted_recipients").delete().eq("account_reference", METER);
  await db.from("accounts").delete().eq("name", ACCOUNT_NAME);
  await db.from("user_phone_numbers").delete().eq("user_id", userId);
  await db.from("phone_verification_codes").delete().eq("user_id", userId);
  await db.rpc("set_phone_utility_release", { p_enabled: false });
  await db.from("phone_sms_control").update({ enabled: false }).eq("singleton", true);
});

async function verify(page: Page, number: string) {
  const before = texts.length;
  await page.getByLabel("Mobile number").fill(number);
  await page.getByRole("button", { name: "Send code" }).click();
  await expect.poll(() => texts.length).toBe(before + 1);
  const sent = texts[before];
  expect(sent.to).toBe(`+25${number}`);
  const code = /\d{6}/.exec(sent.text)![0];
  await page.getByLabel(/^Code sent to/).fill(code);
  await page.getByRole("button", { name: "Verify" }).click();
}

test("verify two numbers and choose the one used for transactions", async ({ page }, info) => {
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });

  await page.goto("/onboarding/phone");
  await shot("onboarding-phone");
  await page.goto("/settings/phone-numbers");
  await shot("settings-empty");
  await verify(page, FIRST);
  await expect(page.getByText("Primary · used for your transactions")).toBeVisible();
  await shot("settings-first");

  await adminClient().from("phone_sms_operations").update({ created_at: new Date(Date.now() - 61_000).toISOString(), dispatched_at: new Date(Date.now() - 61_000).toISOString() }).not("id", "is", null);
  await page.reload();
  await page.getByRole("button", { name: "Add another number" }).click();
  await verify(page, SECOND);
  await expect(page.getByRole("button", { name: "Yes, make it primary" })).toBeVisible();
  await expect(page.getByText("078 900 0222")).toBeVisible();
  await expect(page.getByRole("button", { name: "Yes, make it primary" })).toBeEnabled();
  await shot("settings-second");
  await page.getByRole("button", { name: /^No, keep/ }).click();

  await page.goto("/settings");
  await expect(page.getByRole("link", { name: /Phone numbers/ })).toBeVisible();
  await shot("settings-index");

  const db = adminClient();
  await db.from("accounts").insert({
    workspace_id: (await db.from("workspace_memberships").select("workspace_id").eq("user_id", await testUserId(db)).eq("role", "owner").limit(1).single()).data!.workspace_id,
    name: ACCOUNT_NAME,
    provider: "mtn_momo",
    currency: "RWF",
  });
  await page.goto("/pay/new/buy_airtime");
  await shot("pay-airtime-mine");
  await page.getByLabel("Another number").check();
  await shot("pay-airtime-other");
  await page.goto("/pay/new/buy_electricity");
  await shot("pay-electricity");
});

test("the app's API picks each code and keeps meters", async ({ baseURL }) => {
  const api = await playwrightRequest.newContext({ baseURL });
  try {
    const signIn = await api.post("/api/mobile/auth/sign-in", { data: { email: E2E_USER.email, password: E2E_USER.password } });
    const headers = { authorization: `Bearer ${(await signIn.json()).access_token}` };

    const config = await (await api.get("/api/mobile/config", { headers })).json();
    expect(config.config).toMatchObject({ utilityPayments: true, phoneVerification: true });

    const listed = await (await api.get("/api/mobile/phones", { headers })).json();
    expect(listed.enabled).toBe(true);
    expect(listed.phones.map((p: { msisdn: string }) => p.msisdn)).toEqual(["250788000111", "250789000222"]);

    const db = adminClient();
    const { data: account } = await db.from("accounts").select("id").eq("name", ACCOUNT_NAME).single();
    const pay = async (data: Record<string, unknown>) => {
      const res = await api.post("/api/mobile/pay/intents", { headers, data: { sourceAccountId: account!.id, idempotencyKey: crypto.randomUUID(), ...data } });
      const body = await res.json();
      if (body.intent) intents.push(body.intent.id);
      return { status: res.status(), body };
    };

    const mine = await pay({ paymentType: "buy_airtime", amountMinor: 500 });
    expect(mine.body.intent.instruction.display).toBe("*182*2*1*1*1*500#");
    const primary = await pay({ paymentType: "buy_airtime", amountMinor: 600, recipientMsisdn: FIRST });
    expect(primary.body.intent.instruction.display).toBe(`*182*2*1*1*2*600*${FIRST}#`);
    const other = await pay({ paymentType: "buy_airtime", amountMinor: 700, recipientMsisdn: SECOND });
    expect(other.body.intent.instruction.display).toBe(`*182*2*1*1*2*700*${SECOND}#`);
    const power = await pay({ paymentType: "buy_electricity", amountMinor: 1500, meterNumber: METER });
    expect(power.body.intent.instruction.display).toBe(`*720*1*${METER}*1500#`);
    expect(power.body.intent.meterNumber).toBe(METER);

    const saved = await (await api.post("/api/mobile/meters", { headers, data: { meterNumber: METER, name: "Home", makeDefault: true } })).json();
    expect(saved.meters[0]).toMatchObject({ meter: METER, name: "Home", isDefault: true });

    // Exercise a new proof through the actual mobile endpoint in French.
    await db.from("phone_sms_operations").update({ created_at: new Date(Date.now() - 61_000).toISOString(), dispatched_at: new Date(Date.now() - 61_000).toISOString() }).not("id", "is", null);
    const op = crypto.randomUUID();
    const started = await api.post("/api/mobile/phones", { headers, data: { action: "start", phone: "0787000333", operationId: op, locale: "fr" } });
    expect(started.status()).toBe(200);
    const challengeId = (await started.json()).challengeId;
    expect(texts.at(-1)?.text).toContain("code OneLedger");
    const code = texts.at(-1)!.text.slice(0, 6);
    const wrong = await api.post("/api/mobile/phones", { headers, data: { action: "confirm", challengeId, code: code === "111111" ? "222222" : "111111", locale: "fr" } });
    expect(wrong.status()).toBe(422);
    const confirmed = await api.post("/api/mobile/phones", { headers, data: { action: "confirm", challengeId, code, locale: "fr" } });
    expect(confirmed.status()).toBe(200);
    const replay = await api.post("/api/mobile/phones", { headers, data: { action: "confirm", challengeId, code, locale: "fr" } });
    expect(replay.status()).toBe(422);
    const receiptId = `stand-in-${texts.length}`;
    const receipt = { sms_id: receiptId, status: "DELIVRD", modified_at: new Date().toISOString() };
    expect((await api.post("/api/phone-sms/delivery", { data: receipt })).status()).toBe(401);
    expect((await api.post("/api/phone-sms/delivery", { headers: { authorization: "Bearer e2e-phone-delivery-secret-not-for-live-use" }, data: receipt })).status()).toBe(200);
    const delivery = await db.from("phone_sms_operations").select("delivery").eq("provider_id", receiptId).single();
    expect(delivery.data?.delivery).toBe("DELIVRD");
    expect((await api.get("/api/admin/phone-sms-health")).status()).toBe(401);
    const health = await api.get("/api/admin/phone-sms-health", { headers: { "x-report-cron-secret": "e2e-phone-health-secret" } });
    expect(health.status()).toBe(200);
    expect(await health.json()).toMatchObject({ currency: "RWF", delivered: 1 });
    const removed = await api.post("/api/mobile/phones", { headers, data: { action: "remove", phoneId: listed.phones[1].id } });
    expect(removed.status()).toBe(200);
    expect((await (await api.get("/api/mobile/phones", { headers })).json()).phones).toHaveLength(2);
  } finally {
    await api.dispose();
  }
});


test("web settings in French can verify a number", async ({ page }) => {
  const db = adminClient();
  const userId = await testUserId(db);
  await db.from("profiles").update({ locale: "fr" }).eq("id", userId);
  await db.from("phone_sms_operations").update({ created_at: new Date(Date.now() - 61_000).toISOString(), dispatched_at: new Date(Date.now() - 61_000).toISOString() }).not("id", "is", null);
  try {
    await page.goto("/settings/phone-numbers");
    await expect(page.getByRole("heading", { name: "Numéros de mobile" })).toBeVisible();
    await page.getByRole("button", { name: "Ajouter un autre numéro" }).click();
    await page.getByLabel("Numéro de mobile").fill("0786000444");
    const before = texts.length;
    await page.getByRole("button", { name: "Envoyer le code" }).click();
    await expect.poll(() => texts.length).toBe(before + 1);
    expect(texts.at(-1)?.text).toContain("code OneLedger");
    const code = texts.at(-1)!.text.slice(0, 6);
    await page.getByLabel(/^Code envoyé au/).fill(code);
    await page.getByRole("button", { name: "Vérifier" }).click();
    await expect(page.getByText("Numéro vérifié.")).toBeVisible();
  } finally { await db.from("profiles").update({ locale: "en" }).eq("id", userId); }
});
