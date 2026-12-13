import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { expect, test } from "./fixtures";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { adminClient } from "./seed";

// With two-step verification on, a password alone must not show anything:
// every page leads to the code prompt until the code is entered.
// Uses its own user, so the shared one never gains a factor.

test.use({ storageState: { cookies: [], origins: [] } });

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
  const signedIn = await user.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (signedIn.error) throw signedIn.error;
  const enrolled = await user.auth.mfa.enroll({ factorType: "totp" });
  if (enrolled.error) throw enrolled.error;
  secret = enrolled.data.totp.secret;
  const verified = await user.auth.mfa.challengeAndVerify({ factorId: enrolled.data.id, code: totp(secret) });
  if (verified.error) throw verified.error;
  return user;
}

/** What a staff grant leaves behind; the grant itself is covered by the database tests. */
async function seedGrant({ status = "approved", expiresInMs = 3_600_000 } = {}) {
  const admin = adminClient();
  const ticket = await admin.from("console_support_tickets")
    .insert({ subject: "Lost phone", category: "account_access", customer_id: userId }).select("id").single();
  if (ticket.error) throw ticket.error;
  const grant = await admin.from("mfa_reset_requests").insert({
    user_id: userId, ticket_id: ticket.data.id, reason: "Seeded for the test", requested_by: userId,
    status, expires_at: new Date(Date.now() + expiresInMs).toISOString(),
  });
  if (grant.error) throw grant.error;
}

test.beforeAll(async () => {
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

// Removing the authenticator signs the account out; the password now suffices.
async function signInAgain(page: import("@playwright/test").Page) {
  await expect(page).toHaveURL(/\/login\?.*two_step=off/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/settings\/security/);
}

let recoveryCode = "";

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
  const url = process.env.E2E_SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!;
  assertNotProductionSupabaseUrl(url);
  const other = createClient(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
  await other.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });

  await signIn(page);
  await page.getByRole("button", { name: "Lost your authenticator?" }).click();
  await page.getByLabel("Recovery code").fill(recoveryCode);
  await page.getByRole("button", { name: "Use recovery code" }).click();
  await signInAgain(page);
  await expect(page.getByLabel("Account menu")).toBeVisible();
  const { data } = await adminClient().auth.admin.mfa.listFactors({ userId });
  expect(data?.factors ?? []).toHaveLength(0);
  expect((await other.auth.refreshSession()).error).not.toBeNull();
});

test("an approved Support reset can be completed once signed in", async ({ page }) => {
  // The staff grant is covered by the database tests; seed its result.
  const admin = adminClient();
  const user = await enrol();
  await seedGrant();

  await signIn(page);
  await page.getByRole("button", { name: "Reset two-step verification" }).click();
  await signInAgain(page);
  const { data } = await admin.auth.admin.mfa.listFactors({ userId });
  expect(data?.factors ?? []).toHaveLength(0);
  // Sessions that existed before the reset are ended with it.
  expect((await user.auth.getUser()).error).not.toBeNull();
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
