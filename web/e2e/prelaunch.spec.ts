import { randomUUID } from "node:crypto";
import http from "node:http";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { assertNotProductionSupabaseUrl } from "./production-guard";

// End to end for the pre-launch hold (lib/prelaunch.ts): with
// PRELAUNCH_HOLD_ENABLED=true a new web sign-up creates the account but, instead
// of the sign-in page, shows the countdown banner, and sends the countdown email.
//
// Runs against the second web server in playwright.config.ts (port 3418, hold on,
// Resend pointed at the stand-in below via RESEND_BASE_URL), project "prelaunch".
// The ordinary suite's server (hold off) is untouched, so signup-email.spec.ts
// keeps proving the normal flow.

test.use({ storageState: { cookies: [], origins: [] } });

const FAKE_RESEND_PORT = 3419;
type Sent = { to: string[]; subject: string; html: string; text: string };
const sent: Sent[] = [];
let fakeResend: http.Server;

test.beforeAll(async () => {
  fakeResend = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        const payload = JSON.parse(body);
        sent.push({
          to: [payload.to].flat(),
          subject: payload.subject,
          html: payload.html ?? "",
          text: payload.text ?? "",
        });
      } catch { /* not an email */ }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: `fake-${randomUUID()}` }));
    });
  });
  await new Promise<void>((resolve) => fakeResend.listen(FAKE_RESEND_PORT, "127.0.0.1", resolve));
});
test.afterAll(() => new Promise<void>((resolve) => fakeResend.close(() => resolve())));

function admin(): SupabaseClient {
  let url = process.env.E2E_SUPABASE_URL;
  let key = process.env.E2E_SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    const status = JSON.parse(
      execFileSync("supabase", ["status", "--output", "json"], {
        encoding: "utf8",
        cwd: path.resolve(__dirname, "..", ".."),
      }),
    ) as { API_URL?: string; SERVICE_ROLE_KEY?: string };
    url = status.API_URL;
    key = status.SERVICE_ROLE_KEY;
  }
  if (!url || !key) throw new Error("Could not resolve local Supabase creds");
  assertNotProductionSupabaseUrl(url);
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

let email = "";
const password = "e2e-Passw0rd-prelaunch";

test.beforeEach(async () => {
  email = `e2e-prelaunch-${randomUUID()}@oneledger.test`;
  sent.length = 0;
  // Nobody has flipped the console's launch switch (prelaunch-opening.spec.ts flips and resets it).
  const { error } = await admin().from("platform_launch_state").update({ launched: false, launched_at: null }).eq("singleton", true);
  expect(error).toBeNull();
});

test.afterEach(async () => {
  const db = admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email === email);
  if (!user) return;
  await db.from("account_deletion_requests").upsert({
    user_id: user.id,
    status: "scheduled",
    requested_at: new Date(Date.now() - 31 * 86_400_000).toISOString(),
    scheduled_for: new Date(Date.now() - 1_000).toISOString(),
  });
  const { error } = await db.rpc("execute_account_deletion", { p_user_id: user.id });
  expect(error).toBeNull();
});

async function signUp(page: import("@playwright/test").Page) {
  await page.goto("/signup");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(password);
  await page.getByRole("button", { name: /sign up|create account/i }).click();
}

test("signing up creates a held account and shows the countdown, not sign-in", async ({ page }) => {
  await signUp(page);

  await expect(page).toHaveURL(/\/prelaunch$/);
  const banner = page.getByTestId("prelaunch-banner");
  await expect(banner).toBeVisible();
  await expect(page.getByTestId("prelaunch-countdown")).toHaveText("Launching soon");
  await expect(banner).not.toContainText(/January|days? to go/);
  await expect(page.getByRole("button", { name: /sign in/i })).toHaveCount(0);

  // The account really exists (so the platform console can list it), is held
  // and is unconfirmed - it cannot be used.
  const db = admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email === email);
  expect(user).toBeTruthy();
  expect(user!.app_metadata.prelaunch_hold).toBe(true);
  expect(user!.email_confirmed_at).toBeFalsy();
  const { data: profile } = await db.from("profiles").select("id").eq("id", user!.id);
  expect(profile?.length ?? 0).toBeGreaterThan(0);

  // Exactly one email, and it is the countdown one - no confirmation code or link.
  await expect.poll(() => sent.filter((m) => m.to.includes(email)).length).toBe(1);
  const mail = sent.find((m) => m.to.includes(email))!;
  expect(mail.subject).toContain("OneLedger is launching soon");
  expect(mail.text).toContain("We'll email you the moment it opens");
  expect(mail.html + mail.text).not.toMatch(/January|days? to go/);
  expect(mail.html + mail.text).not.toMatch(/token_hash|auth\/confirm/);
  // Text only: the HTML's six-digit colours would look like a code.
  expect(mail.text).not.toMatch(/\b\d{6}\b/);
});

test("a held account that signs in is shown the countdown and never reaches the app", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/prelaunch$/);

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/prelaunch$/);

  // No session was issued: a protected page still bounces to login.
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("a wrong password still gets the ordinary sign-in error", async ({ page }) => {
  await signUp(page);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password-1");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("alert")).toBeVisible();
});

test("an operator-confirmed held account is still kept on the countdown", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/prelaunch$/);
  const db = admin();
  const { data } = await db.auth.admin.listUsers({ perPage: 1000 });
  const user = data.users.find((u) => u.email === email)!;
  await db.auth.admin.updateUserById(user.id, { email_confirm: true });

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/prelaunch$/);
  await page.goto("/transactions");
  await expect(page).toHaveURL(/\/login/);
});

test("signing up with an address that already exists looks identical and sends nothing more", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/prelaunch$/);
  await expect.poll(() => sent.length).toBe(1);

  await signUp(page);
  await expect(page).toHaveURL(/\/prelaunch$/);
  expect(sent.length).toBe(1);
});
