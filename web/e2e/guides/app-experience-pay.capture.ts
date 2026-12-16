import { createClient } from "@supabase/supabase-js";
import { expect, test, type BrowserContext } from "@playwright/test";

import { payButton } from "../fixtures";
import { resolveLocalSupabaseCredentials } from "../local-supabase";
import { assertNotProductionSupabaseUrl } from "../production-guard";
import { E2E_USER } from "../test-users";
import { ClipRecorder } from "./recorder";

// Storyboard for the "Want OneLedger to open on Pay?" suggestion clip:
// Classic opens on the dashboard and needs a tap to reach Pay; Express
// opens straight on Pay. Kept under 5 seconds so it can play once
// without needing a pause control (WCAG 2.2.2). Runs only in the guide-clips Playwright project
// (never in the normal e2e run), against the disposable local stack.

test.setTimeout(120_000);

const LAUNCH_COOKIE = "ol_launched";

function admin() {
  const { url, serviceRoleKey } = resolveLocalSupabaseCredentials();
  assertNotProductionSupabaseUrl(url);
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function userId(): Promise<string> {
  const { data, error } = await admin().auth.admin.listUsers();
  if (error) throw error;
  const user = data.users.find((u) => u.email === E2E_USER.email);
  if (!user) throw new Error("e2e user missing");
  return user.id;
}

/** Sets the experience directly and hides every suggestion, so the clip shows only the two screens. */
async function prepare(experience: "classic" | "express") {
  const db = admin();
  const id = await userId();
  const saved = await db
    .from("profiles")
    .update({ app_experience: experience, app_experience_updated_at: new Date().toISOString() })
    .eq("id", id);
  if (saved.error) throw saved.error;
  const quiet = await db.from("user_feature_discovery").upsert(
    ["app_experience", "app_experience_pay_prompt"].map((feature_key) => ({
      user_id: id,
      feature_key,
      state: "dismissed",
      version: 1,
      shown_count: 1,
    })),
    { onConflict: "user_id,feature_key" },
  );
  if (quiet.error) throw quiet.error;
}

async function reset() {
  const db = admin();
  const id = await userId();
  await db.from("profiles").update({ app_experience: null, app_experience_updated_at: null }).eq("id", id);
  await db.from("user_feature_discovery").delete().eq("user_id", id);
}

async function launch(context: BrowserContext) {
  await context.clearCookies({ name: LAUNCH_COOKIE });
}

test.afterAll(reset);

test("app-experience-pay", async ({ page, context }) => {
  await prepare("classic");

  // Warm-up load, off camera, so fonts and data are cached.
  await launch(context);
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  await launch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await page.waitForLoadState("networkidle");

  const clip = new ClipRecorder(page, "app-experience-pay");
  await clip.start();
  clip.mark("Classic opens on your dashboard");
  await clip.hold(1200);
  await clip.tap(payButton(page));
  await expect(page.getByRole("dialog")).toBeVisible();
  await clip.hold(1100);

  await clip.pause();
  await prepare("express");
  await launch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/pay/);
  await page.waitForLoadState("networkidle");
  await clip.resume();
  clip.mark("Express opens on Pay");
  await clip.hold(2000);

  await clip.finish();
});
