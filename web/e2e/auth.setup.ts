import { createClient } from "@supabase/supabase-js";
import { test as setup, expect } from "@playwright/test";
import { resolveLocalSupabaseCredentials } from "./local-supabase";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { AUTH_STORAGE_STATE_PATH, E2E_USER } from "./test-users";

setup("create and sign in the e2e test user", async ({ page }) => {
  const { url, serviceRoleKey } = resolveLocalSupabaseCredentials();
  assertNotProductionSupabaseUrl(url);

  const adminClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Idempotent: a re-run against an already-seeded local stack (e.g. a
  // developer running the suite twice without restarting `supabase
  // start`) reuses the existing user rather than failing on a duplicate-
  // email conflict.
  const { data: existingUsers } = await adminClient.auth.admin.listUsers();
  const alreadyExists = existingUsers?.users.some((u) => u.email === E2E_USER.email);

  if (!alreadyExists) {
    const { error } = await adminClient.auth.admin.createUser({
      email: E2E_USER.email,
      password: E2E_USER.password,
      // Bypasses the email-confirmation round trip (auth.email.enable_
      // confirmations = true in supabase/config.toml) - this is test
      // setup with direct admin access, not a stand-in for the real
      // signup flow, which the suite never needs to re-verify here.
      email_confirm: true,
    });
    if (error) throw error;
  }

  const { data: seededUsers } = await adminClient.auth.admin.listUsers();
  const seededUser = seededUsers.users.find((user) => user.email === E2E_USER.email);
  if (!seededUser) throw new Error("E2E user was not provisioned.");
  const { error: onboardingError } = await adminClient
    .from("profiles")
    .update({ onboarding_step: "completed", onboarding_completed_at: new Date().toISOString() })
    .eq("id", seededUser.id);
  if (onboardingError) throw onboardingError;

  await page.goto("/login");
  await page.getByLabel("Email").fill(E2E_USER.email);
  // exact: true - the login form's show/hide toggle button carries its own
  // aria-label ("Show password"), which also matches a substring search for
  // "Password" and would otherwise resolve to two elements.
  await page.getByLabel("Password", { exact: true }).fill(E2E_USER.password);
  await page.getByRole("button", { name: "Sign in" }).click();

  // A real sign-in through the actual UI, not a fabricated cookie - the
  // storage state saved below is exactly what a genuine session leaves
  // behind, so every dependent test exercises the real auth path.
  await expect(page.getByLabel("Account menu")).toBeVisible();

  // The one-time "welcome back" marker (lib/brand/signin-greeting.ts) belongs
  // to this sign-in, not to the saved state every other spec starts from.
  await page.context().clearCookies({ name: "ol_signin_greeting" });

  await page.context().storageState({ path: AUTH_STORAGE_STATE_PATH });
});
