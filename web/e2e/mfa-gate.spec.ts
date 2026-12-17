import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import http, { type Server } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./fixtures";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { adminClient } from "./seed";

// With two-step verification on, a password alone must not show anything:
// every page leads to the code prompt until the code is entered.
// Uses its own user, so the shared one never gains a factor.

test.use({ storageState: { cookies: [], origins: [] }, baseURL: "http://127.0.0.1:3420" });

// Stand-in for the mail provider, to read the emailed reset code.
const sent: { to: string[]; subject: string; html: string }[] = [];
let mail: Server;

const EMAIL = `mfa-gate-${Math.random().toString(36).slice(2, 8)}@oneledger.test`;
const PASSWORD = "Mfa-gate-e2e-passphrase-1!";

function totp(secret: string, at = Date.now()): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 0xf;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

let userId = "";
let secret = "";

/** A password session with a freshly verified authenticator (sets `secret`). */
async function enrol() {
  const url = process.env.E2E_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  assertNotProductionSupabaseUrl(url);
  const user = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  // An earlier test may have finished set-up; a second authenticator cannot be
  // added from a password-only session.
  const existing = await adminClient().auth.admin.mfa.listFactors({ userId });
  if (existing.error) throw existing.error;
  for (const f of existing.data.factors) {
    const removed = await adminClient().auth.admin.mfa.deleteFactor({ userId, id: f.id });
    if (removed.error) throw removed.error;
  }
  const signedIn = await user.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  const enrolled = await user.auth.mfa.enroll({ factorType: "totp" });
  if (enrolled.error) throw enrolled.error;
  secret = enrolled.data.totp.secret;
  const verified = await user.auth.mfa.challengeAndVerify({ factorId: enrolled.data.id, code: totp(secret) });
  if (verified.error) throw verified.error;
  return user;
}

/** A session past the code, using the authenticator currently enrolled. */
async function enrolledSession() {
  const client = await apiClient();
  const { data } = await client.auth.mfa.listFactors();
  const verified = await client.auth.mfa.challengeAndVerify({ factorId: data!.totp[0].id, code: totp(secret) });
  if (verified.error) throw verified.error;
  return client;
}

/** What a staff grant leaves behind; the grant itself is covered by the database tests. */
async function seedGrant({ status = "approved", expiresInMs = 3_600_000 } = {}) {
  const admin = adminClient();
  const ticket = await admin.from("console_support_tickets")
    .insert({ subject: "Lost phone", category: "account_access", customer_id: userId }).select("id").single();
  if (ticket.error) throw ticket.error;
  const grant = await admin.from("mfa_reset_requests").insert({
    user_id: userId, ticket_id: ticket.data.id, reason: "Seeded for the test", requested_by: userId,
    status, expires_at: new Date(Date.now() + expiresInMs).toISOString(), customer_email: EMAIL,
  });
  if (grant.error) throw grant.error;
}

test.beforeAll(async () => {
  mail = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const payload = JSON.parse(body);
      sent.push({ to: [payload.to].flat(), subject: payload.subject, html: payload.html });
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: "e2e" }));
    });
  });
  await new Promise<void>((resolve) => mail.listen(3421, "127.0.0.1", resolve));
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.createUser({ email: EMAIL, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  const done = await admin.from("profiles")
    .update({ onboarding_step: "completed", onboarding_completed_at: new Date().toISOString() })
    .eq("id", userId);
  if (done.error) throw done.error;

  await enrol();
});

test.afterAll(async () => {
  await new Promise((resolve) => mail.close(resolve));
  if (userId) await adminClient().auth.admin.deleteUser(userId);
});

test.describe.configure({ mode: "serial" });

async function signIn(page: import("@playwright/test").Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/auth\/mfa/);
}

test("a password alone shows only the code prompt, and the code unlocks", async ({ page }) => {
  await signIn(page);
  for (const path of ["/", "/transactions", "/settings/security"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/auth\/mfa/);
  }
  await expect(page.getByLabel("Account menu")).toHaveCount(0);

  await page.getByLabel("Six-digit authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByLabel("Account menu")).toBeVisible();
});

// Removing the authenticator signs the account out. The password then opens
// only two-step set-up, until a new authenticator is verified.
async function signInAndReenrol(page: import("@playwright/test").Page) {
  await expect(page).toHaveURL(/\/login\?.*two_step=off/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/auth\/mfa\/setup(\?|$)/);

  // Nothing else opens: not a page, not the data API with the same password.
  for (const path of ["/", "/transactions", "/settings/security"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/^https?:\/\/[^/]+\/auth\/mfa\/setup(\?|$)/);
  }
  const passwordOnly = await apiClient();
  expect((await passwordOnly.from("accounts").select("id")).status).toBe(401);

  await page.getByRole("button", { name: "Add authenticator" }).click();
  secret = (await page.locator("code").textContent())!.trim();
  await page.getByLabel("Verification code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify and enable" }).click();
  await page.getByRole("button", { name: "Continue to OneLedger" }).click();
  await expect(page.getByLabel("Account menu")).toBeVisible();
  // A password-only token obtained before set-up still needs the code.
  expect((await passwordOnly.from("accounts").select("id")).status).toBe(401);
}

async function apiClient() {
  const url = process.env.E2E_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!;
  assertNotProductionSupabaseUrl(url);
  const client = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (error) throw error;
  return client;
}

let recoveryCode = "";

// Server actions are reachable by id from any page, and the gate is per path.
// Posting one to a page that is open before the code must not run it.
test("a password-only session cannot run a signed-in action through an open page", async ({ page }) => {
  const manifest = JSON.parse(readFileSync(".next/server/server-reference-manifest.json", "utf8")) as {
    node: Record<string, { exportedName?: string }>;
  };
  const id = Object.entries(manifest.node).find(([, a]) => a.exportedName === "createApiKey")![0];
  const call = async (path: string) => {
    const res = await page.request.post(path, {
      headers: { "next-action": id, accept: "text/x-component", "content-type": "text/plain;charset=UTF-8" },
      data: JSON.stringify([{ name: "probe", scopes: ["transactions:read"] }]),
      maxRedirects: 0,
    });
    return res.text();
  };
  // The action's own refusal: seeing it means the action ran.
  const ran = "The developer API";

  await signIn(page);
  await expect(page.getByLabel("Six-digit authenticator code")).toBeVisible();
  for (const path of ["/legal/android-privacy", "/auth/mfa", "/login"]) {
    expect(await call(path), path).not.toContain(ran);
  }

  // Control: the same request does run once the code has been entered.
  await page.getByLabel("Six-digit authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByLabel("Account menu")).toBeVisible();
  expect(await call("/legal/android-privacy")).toContain(ran);
});

test("recovery codes can be created once signed in", async ({ page }) => {
  await signIn(page);
  await page.getByLabel("Six-digit authenticator code").fill(totp(secret));
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await expect(page.getByLabel("Account menu")).toBeVisible();

  await page.goto("/settings/security");
  await page.getByRole("button", { name: "Create recovery codes" }).click();
  const code = page.getByText(/^[0-9a-f]{4}(-[0-9a-f]{4}){3}$/).first();
  await expect(code).toBeVisible();
  recoveryCode = (await code.textContent())!;
});

test("a recovery code removes the authenticator and lets the password in", async ({ page }) => {
  // Someone else who has the password, waiting at the code prompt.
  const other = await apiClient();
  // And a device already past the code, such as a lost phone.
  const lostPhone = await enrolledSession();
  expect((await lostPhone.from("accounts").select("id")).error).toBeNull();

  await signIn(page);
  await page.getByRole("button", { name: "Lost your authenticator?" }).click();
  await page.getByLabel("Recovery code").fill(recoveryCode);
  await page.getByRole("button", { name: "Use recovery code" }).click();
  await expect(page).toHaveURL(/\/login\?.*two_step=off/);
  const { data } = await adminClient().auth.admin.mfa.listFactors({ userId });
  expect(data?.factors ?? []).toHaveLength(0);
  expect((await other.auth.refreshSession()).error).not.toBeNull();
  // Its access token has not expired, yet reads nothing.
  expect((await lostPhone.from("accounts").select("id")).status).toBe(401);
  await signInAndReenrol(page);
});

test("an approved Support reset can be completed once signed in", async ({ page }) => {
  // The staff grant is covered by the database tests; seed its result.
  const admin = adminClient();
  const user = await enrol();
  await seedGrant();

  await signIn(page);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByLabel("Code from the email")).toBeVisible();
  const email = sent.findLast((m) => m.subject === "Your OneLedger two-step reset code")!;
  expect(email.to).toEqual([EMAIL]);
  const code = email.html.match(/<strong>(\d{8})<\/strong>/)![1];

  await page.getByLabel("Code from the email").fill(code === "00000000" ? "11111111" : "00000000");
  await page.getByRole("button", { name: "Reset two-step verification" }).click();
  await expect(page.getByText("That code is not right.")).toBeVisible();
  await page.getByLabel("Code from the email").fill(code);
  await page.getByRole("button", { name: "Reset two-step verification" }).click();
  await expect(page).toHaveURL(/\/login\?.*two_step=off/);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId });
  expect(data?.factors ?? []).toHaveLength(0);
  // Sessions that existed before the reset are ended with it.
  expect((await user.auth.getUser()).error).not.toBeNull();
  await signInAndReenrol(page);
});

const resetButton = (page: import("@playwright/test").Page) =>
  page.getByRole("button", { name: "Reset two-step verification" });

test("a withdrawn or expired approval is not offered", async ({ page }) => {
  await enrol();
  await seedGrant({ status: "cancelled" });
  await seedGrant({ expiresInMs: -60_000 });

  await signIn(page);
  await expect(page.getByLabel("Six-digit authenticator code")).toBeVisible();
  await expect(resetButton(page)).toHaveCount(0);
});

test("an approval cannot remove an authenticator set up after it", async ({ page }) => {
  const admin = adminClient();
  const cleared = await admin.from("mfa_reset_requests").update({ status: "cancelled" }).eq("user_id", userId);
  if (cleared.error) throw cleared.error;
  const factors = await admin.auth.admin.mfa.listFactors({ userId });
  for (const f of factors.data?.factors ?? []) await admin.auth.admin.mfa.deleteFactor({ userId, id: f.id });
  await seedGrant();
  await enrol();

  await signIn(page);
  await expect(page.getByLabel("Six-digit authenticator code")).toBeVisible();
  await expect(resetButton(page)).toHaveCount(0);
});

test("a queued reset notice is emailed once, to the address on file", async ({ request }) => {
  const queued = await adminClient().from("mfa_security_notices")
    .insert({ user_id: userId, kind: "reset_approved", email: EMAIL });
  expect(queued.error).toBeNull();
  const tick = () => request.post("/api/cron/security-notices", { headers: { "x-report-cron-secret": "e2e-bills-cron-secret" } });
  expect((await request.post("/api/cron/security-notices")).status()).toBe(401);
  const before = sent.length;
  expect((await tick()).ok()).toBeTruthy();
  expect((await tick()).ok()).toBeTruthy();
  expect(sent.slice(before).filter((m) => m.to.includes(EMAIL))).toHaveLength(1);
});
