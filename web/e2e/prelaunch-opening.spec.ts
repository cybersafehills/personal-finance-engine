import { randomUUID } from "node:crypto";
import http from "node:http";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { assertNotProductionSupabaseUrl } from "./production-guard";

// Launch rehearsal for the pre-launch hold: someone who signed up DURING
// the hold can, after the launch switch is flipped (setLaunched below, the
// row the console's Launch page changes; both servers read it uncached), receive a
// real confirmation email, verify, and enter their ORIGINAL account and
// workspace - with no second signup. Verification mail comes from Supabase
// Auth's own SMTP (local mail catcher); countdown mail from the Resend
// stand-in below.

test.use({ storageState: { cookies: [], origins: [] } });

const BEFORE = "http://127.0.0.1:3418";
const AFTER = "http://127.0.0.1:3425";
const CRON = { "x-report-cron-secret": "e2e-opening-cron-secret" };
const MAIL_BASE = process.env.E2E_MAILPIT_URL ?? "http://127.0.0.1:54324";
const PASSWORD = "e2e-Passw0rd-opening";

const countdownMail: Array<{ to: string[]; subject: string }> = [];
let fakeResend: http.Server;

test.beforeAll(async () => {
  fakeResend = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      try {
        const p = JSON.parse(body);
        countdownMail.push({ to: [p.to].flat(), subject: p.subject });
      } catch { /* ignore */ }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: `fake-${randomUUID()}` }));
    });
  });
  // 3419 may already be held by prelaunch.spec.ts's stand-in; specs run serially.
  await new Promise<void>((resolve) => fakeResend.listen(3419, "127.0.0.1", resolve));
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

const created: string[] = [];
const newEmail = () => {
  const e = `e2e-opening-${randomUUID()}@oneledger.test`;
  created.push(e);
  return e;
};

async function findUser(email: string) {
  const { data } = await admin().auth.admin.listUsers({ perPage: 1000 });
  return data.users.find((u) => u.email === email);
}

async function workspaceIds(userId: string): Promise<string[]> {
  const { data } = await admin().from("workspace_memberships").select("workspace_id").eq("user_id", userId);
  return (data ?? []).map((r) => r.workspace_id as string).sort();
}

async function mailFor(to: string): Promise<Array<{ ID: string }>> {
  const r = await fetch(`${MAIL_BASE}/api/v1/messages?query=${encodeURIComponent(`to:"${to}"`)}&limit=200`);
  if (!r.ok) return [];
  const list = ((await r.json()) as { messages?: Array<{ ID: string; To: Array<{ Address: string }> }> }).messages ?? [];
  // The catcher's search is loose on hyphenated addresses: keep exact recipients only.
  return list.filter((m) => m.To.some((t) => t.Address.toLowerCase() === to.toLowerCase()));
}

/** Waits for the Nth message to `to` and returns its token_hash link and 6-digit code. */
async function confirmationMail(to: string, count = 1) {
  for (let i = 0; i < 25; i++) {
    const list = await mailFor(to);
    if (list.length >= count) {
      const msg = (await (await fetch(`${MAIL_BASE}/api/v1/message/${list[0].ID}`)).json()) as {
        HTML?: string;
        Text?: string;
      };
      const body = `${msg.HTML ?? ""}\n${msg.Text ?? ""}`.replace(/&amp;/g, "&");
      const hash = body.match(/token_hash=([^&"'\s<>]+)/)?.[1];
      const code = (msg.Text ?? "").match(/\b(\d{6})\b/)?.[1];
      if (hash) return { tokenHash: hash, code };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("no confirmation email arrived");
}

async function signUpOnCountdown(page: Page, email: string) {
  await page.goto(`${BEFORE}/signup`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign up|create account/i }).click();
  await expect(page).toHaveURL(/\/prelaunch$/);
}

const runOpening = (query = "") =>
  fetch(`${AFTER}/api/cron/prelaunch-opening${query}`, { method: "POST", headers: CRON }).then(
    async (r) => ({ status: r.status, body: (await r.json()) as Record<string, unknown> }),
  );

// The console's launch switch (public.platform_launch_state). Both servers read it uncached.
async function setLaunched(launched: boolean) {
  const { error } = await admin().from("platform_launch_state").update({
    launched,
    launched_at: launched ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq("singleton", true);
  expect(error).toBeNull();
}

test.beforeEach(async () => {
  countdownMail.length = 0;
  await setLaunched(false);
});

test.afterAll(async () => {
  await setLaunched(false);
  const db = admin();
  for (const email of created) {
    const user = await findUser(email);
    if (!user) continue;
    await db.from("account_deletion_requests").upsert({
      user_id: user.id,
      status: "scheduled",
      requested_at: new Date(Date.now() - 31 * 86_400_000).toISOString(),
      scheduled_for: new Date(Date.now() - 1_000).toISOString(),
    });
    await db.rpc("execute_account_deletion", { p_user_id: user.id });
  }
});

test("a countdown signup verifies after the cutoff and enters the SAME account and workspace", async ({ page }) => {
  const email = newEmail();

  // Before the cutoff: held, unverified, countdown email only, cannot enter.
  await signUpOnCountdown(page, email);
  const before = (await findUser(email))!;
  expect(before.email_confirmed_at).toBeFalsy();
  expect(before.app_metadata.prelaunch_hold).toBe(true);
  const workspaces = await workspaceIds(before.id);
  expect(workspaces).toHaveLength(1);
  await expect.poll(() => countdownMail.filter((m) => m.to.includes(email)).length).toBe(1);
  expect(await mailFor(email)).toHaveLength(0); // no Supabase confirmation mail yet
  await page.goto(`${BEFORE}/`);
  await expect(page).toHaveURL(/\/login/);

  // The job refuses to send until someone flips the launch switch.
  const early = await fetch(`${BEFORE}/api/cron/prelaunch-opening`, { method: "POST", headers: CRON });
  expect(early.status).toBe(409);
  await setLaunched(true);

  // After the cutoff: unauthenticated callers are refused; a dry run lists but sends nothing.
  expect((await fetch(`${AFTER}/api/cron/prelaunch-opening`, { method: "POST" })).status).toBe(401);
  const dry = await runOpening("?dry_run=1&batch=100");
  expect(dry.status).toBe(200);
  expect(dry.body.dryRun).toBe(true);
  expect(dry.body.eligible).toBeGreaterThanOrEqual(1);
  expect(JSON.stringify(dry.body)).not.toContain("@");
  expect(await mailFor(email)).toHaveLength(0);

  // The real run emails a real confirmation (retry until our account is covered).
  for (let i = 0; i < 5 && !(await findUser(email))!.app_metadata.prelaunch_opening_sent_at; i++) {
    const run = await runOpening("?batch=100");
    expect(run.status).toBe(200);
  }
  const sent = (await findUser(email))!;
  expect(typeof sent.app_metadata.prelaunch_opening_sent_at).toBe("string");
  expect(sent.app_metadata.prelaunch_opening_claim_at).toBeUndefined();
  expect(sent.app_metadata.prelaunch_hold).toBe(true);
  const { tokenHash } = await confirmationMail(email);

  // Repeat runs do not send a second opening notice.
  await runOpening("?batch=100");
  expect(await mailFor(email)).toHaveLength(1);

  // Follow the emailed link (host rewritten to the post-cutoff server): it needs a click.
  await page.goto(`${AFTER}/auth/confirm?token_hash=${tokenHash}&type=email`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(/\/onboarding\/profile$/);

  // Same account, same workspace, nothing duplicated.
  const after = (await findUser(email))!;
  expect(after.id).toBe(before.id);
  expect(after.email_confirmed_at).toBeTruthy();
  expect(await workspaceIds(after.id)).toEqual(workspaces);
  const { data: all } = await admin().auth.admin.listUsers({ perPage: 1000 });
  expect(all.users.filter((u) => u.email === email)).toHaveLength(1);

  // And they can now sign in normally with the password they chose during the countdown.
  await page.context().clearCookies();
  await page.goto(`${AFTER}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).not.toHaveURL(/\/(login|prelaunch)/);
  expect(await workspaceIds(after.id)).toEqual(workspaces);
});

test("a held account that signs in after launch gets a fresh confirmation and can finish with the code", async ({ page }) => {
  const email = newEmail();
  await signUpOnCountdown(page, email);
  const before = (await findUser(email))!;
  await setLaunched(true);

  // Never received the opening email: sign in with the right password.
  await page.goto(`${AFTER}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/verify-email$/);
  await expect(page.getByText(email)).toBeVisible();

  const { code } = await confirmationMail(email);
  expect(code).toBeTruthy();
  await page.getByLabel("Verification code").fill(code!);
  await page.getByRole("button", { name: "Confirm email" }).click();
  await expect(page).toHaveURL(/\/onboarding\/profile$/);
  expect((await findUser(email))!.id).toBe(before.id);
});

test("a wrong link is recoverable and a wrong password gets no email", async ({ page }) => {
  const email = newEmail();
  await signUpOnCountdown(page, email);
  await setLaunched(true);

  await page.goto(`${AFTER}/auth/confirm?token_hash=not-a-real-token&type=email`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(/\/verify-email\?status=(invalid|expired)/);

  await page.goto(`${AFTER}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("not-the-password-1");
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).toHaveURL(/\/login/);
  expect(await mailFor(email)).toHaveLength(0);
});

test("existing verified users and fresh post-cutoff signups still work", async ({ page }) => {
  await setLaunched(true);
  const db = admin();
  const verified = newEmail();
  const { error } = await db.auth.admin.createUser({ email: verified, password: PASSWORD, email_confirm: true });
  expect(error).toBeNull();
  await page.goto(`${AFTER}/login`);
  await page.getByLabel("Email").fill(verified);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /^sign in$/i }).click();
  await expect(page).not.toHaveURL(/\/(login|prelaunch|verify-email)/);

  await page.context().clearCookies();
  const fresh = newEmail();
  await page.goto(`${AFTER}/signup`);
  await page.getByLabel("Email").fill(fresh);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: /sign up|create account/i }).click();
  await expect(page).toHaveURL(/\/verify-email$/); // ordinary flow, not the countdown
  const u = (await findUser(fresh))!;
  expect(u.app_metadata.prelaunch_hold).toBeUndefined();
  const { tokenHash } = await confirmationMail(fresh);
  await page.goto(`${AFTER}/auth/confirm?token_hash=${tokenHash}&type=email`);
  await page.getByRole("button", { name: "Confirm my email" }).click();
  await expect(page).toHaveURL(/\/onboarding\/profile$/);

  // The opening job never touches either of them.
  const before = JSON.stringify((await findUser(verified))!.app_metadata);
  await runOpening("?batch=100");
  expect(JSON.stringify((await findUser(verified))!.app_metadata)).toBe(before);
  expect((await findUser(fresh))!.app_metadata.prelaunch_opening_sent_at).toBeUndefined();
});
