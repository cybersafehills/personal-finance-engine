import { createClient } from "@supabase/supabase-js";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

import { payButton } from "./fixtures";

import { resolveLocalSupabaseCredentials } from "./local-supabase";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { E2E_USER } from "./test-users";

// App Experience (Classic / Express), web. Runs on its own server with
// APP_EXPERIENCE_ENABLED=true (playwright.config.ts, project "app-experience").
// The web parts of the manual matrix in
// docs/app-experiences/07_QA_AND_RELEASE_PLAN.md: settings, the launch
// redirect and what it must leave alone, the device override, discovery, and
// accessibility. Every test starts from, and leaves, a Classic account with no
// discovery record, so the shared e2e user is unchanged for other specs.

test.describe.configure({ mode: "serial" });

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

async function resetAccount() {
  const db = admin();
  const id = await userId();
  const reset = await db.from("profiles").update({ app_experience: null, app_experience_updated_at: null }).eq("id", id);
  if (reset.error) throw reset.error;
  const cleared = await db.from("user_feature_discovery").delete().eq("user_id", id);
  if (cleared.error) throw cleared.error;
}

async function discoveryState(key = "app_experience"): Promise<string | null> {
  const { data } = await admin()
    .from("user_feature_discovery")
    .select("state")
    .eq("user_id", await userId())
    .eq("feature_key", key)
    .maybeSingle();
  return (data as { state?: string } | null)?.state ?? null;
}

/** A browser launch: a signed-in context that has not opened OneLedger yet in this session. */
async function freshLaunch(context: BrowserContext) {
  await context.clearCookies({ name: LAUNCH_COOKIE });
}

async function chooseExperience(page: Page, label: "Classic" | "Express") {
  await page.goto("/settings/appearance");
  const section = page.locator("#app-experience");
  await expect(section.getByRole("heading", { name: "App Experience" })).toBeVisible();
  await section.getByRole("radio", { name: new RegExp(`^${label}`) }).check();
  await expect(section.getByRole("status")).toContainText(`OneLedger will open on ${label === "Express" ? "Pay" : "Home"}`);
}

test.beforeEach(resetAccount);
test.afterAll(resetAccount);

test("Classic is the default: a launch opens Home and Settings shows Classic selected", async ({ page, context }) => {
  await freshLaunch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);

  await page.goto("/settings/appearance");
  const section = page.locator("#app-experience");
  await expect(section.getByRole("radio", { name: /^Classic/ })).toBeChecked();
  await expect(section.getByRole("radio", { name: /^Express/ })).not.toBeChecked();
  await expect(section.getByText(/only changes where OneLedger opens/)).toBeVisible();
});

test("Express opens Pay once per browser session and leaves explicit navigation alone", async ({ page, context }) => {
  await chooseExperience(page, "Express");

  await freshLaunch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/pay$/);
  await expect(page.getByRole("heading", { name: "Pay", exact: true })).toBeVisible();
  // Honest hand-off copy, and a way back to the dashboard.
  await expect(page.getByText(/Your bank or mobile money provider completes the payment/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to your dashboard" })).toBeVisible();

  // Same session: Home stays Home.
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);

  // A bookmark or a link to another page is never redirected.
  await freshLaunch(context);
  await page.goto("/settings");
  await expect(page).toHaveURL(/\/settings$/);

  // A link with parameters is explicit navigation, not a launch.
  await freshLaunch(context);
  await page.goto("/?from=bookmark");
  await expect(page).toHaveURL(/\/\?from=bookmark$/);
});

test("Undo restores the previous choice", async ({ page, context }) => {
  await chooseExperience(page, "Express");
  const section = page.locator("#app-experience");
  await section.getByRole("button", { name: "Undo" }).click();
  // The radio flips at once; the save is done when the controls are enabled again and the confirmation is gone.
  await expect(section.getByRole("radio", { name: /^Classic/ })).toBeChecked();
  await expect(section.getByRole("radio", { name: /^Classic/ })).toBeEnabled();
  await expect(section.getByRole("button", { name: "Undo" })).toHaveCount(0);

  await freshLaunch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
});

test("a choice for this browser only overrides the account choice here and nowhere else", async ({ page, context, browser }) => {
  await chooseExperience(page, "Express");
  const section = page.locator("#app-experience");
  await section.getByRole("radio", { name: "Only this browser" }).check();
  await section.getByRole("radio", { name: /^Classic/ }).check();
  await expect(section.getByRole("status")).toContainText("in this browser");

  await freshLaunch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);

  // Another browser signed in as the same person still follows the account (Express).
  const other = await browser.newContext({ storageState: await context.storageState() });
  await other.clearCookies({ name: "ol_app_exp_device" });
  await freshLaunch(other);
  const otherPage = await other.newPage();
  await otherPage.goto("/");
  await expect(otherPage).toHaveURL(/\/pay$/);
  await other.close();
});

test("the Settings card can be dismissed and stays dismissed", async ({ page }) => {
  await page.goto("/settings");
  const card = page.getByRole("region", { name: "Make it yours" });
  await expect(card).toBeVisible();
  await expect.poll(discoveryState).toBe("presented");

  await card.getByRole("button", { name: "Dismiss" }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(discoveryState).toBe("dismissed");

  await page.reload();
  await expect(page.getByRole("region", { name: "Make it yours" })).toHaveCount(0);
});

test("the Settings card leads to the choice, and choosing ends discovery", async ({ page }) => {
  await page.goto("/settings");
  await page.getByRole("region", { name: "Make it yours" }).getByRole("link", { name: "Show me how" }).click();
  await expect(page).toHaveURL(/\/settings\/appearance#app-experience$/);

  // Classic is already selected by default (choosing it again saves nothing); pick Express.
  await chooseExperience(page, "Express");
  await expect.poll(discoveryState).toBe("completed");
  await page.goto("/settings");
  await expect(page.getByRole("region", { name: "Make it yours" })).toHaveCount(0);
});

test("App Experience settings and the Pay center have no detectable accessibility violations", async ({ page }) => {
  await page.goto("/settings/appearance");
  await expect(page.locator("#app-experience")).toBeVisible();
  const settings = await new AxeBuilder({ page }).include("#app-experience").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(settings.violations).toEqual([]);

  await page.goto("/pay");
  await expect(page.getByRole("heading", { name: "Pay", exact: true })).toBeVisible();
  const pay = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(pay.violations).toEqual([]);
});

// The Pay suggestion: at the top of the Pay launcher, now and then.
const PAY_PROMPT_KEY = "app_experience_pay_prompt";
const PROMPT_TITLE = "Want OneLedger to open on Pay?";

async function openPay(page: Page) {
  await page.goto("/settings");
  await payButton(page).click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
}

test("the Pay suggestion plays the recorded clip and asks; No thanks ends it everywhere", async ({ page }) => {
  await openPay(page);
  const card = page.getByRole("dialog", { name: PROMPT_TITLE });
  await expect(card).toBeVisible();
  const clip = card.getByRole("button", { name: /Classic opens on your financial dashboard/ });
  await expect(clip).toBeVisible();
  await expect(clip.locator("video")).toHaveAttribute("src", "/guides/app-experience-pay/clip.mp4");
  await expect.poll(() => discoveryState(PAY_PROMPT_KEY)).toBe("presented");
  const axe = await new AxeBuilder({ page }).include("[role=dialog]").withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(axe.violations).toEqual([]);

  await card.getByRole("button", { name: "No thanks, don't suggest this again" }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => discoveryState(PAY_PROMPT_KEY)).toBe("dismissed");
  await expect.poll(() => discoveryState()).toBe("dismissed");

  await page.keyboard.press("Escape");
  await openPay(page);
  await expect(page.getByRole("dialog", { name: PROMPT_TITLE })).toHaveCount(0);
});

test("with Reduce Motion the clip never plays: its steps are stills to page through", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPay(page);
  const card = page.getByRole("dialog", { name: PROMPT_TITLE });
  await expect(card.locator("video")).toHaveCount(0);
  const steps = card.getByRole("group", { name: /Classic opens on your financial dashboard/ });
  await expect(steps).toContainText("1 of 2: Classic opens on your dashboard");
  await steps.getByRole("button", { name: "Next step" }).click();
  await expect(steps).toContainText("2 of 2: Express opens on Pay");
  await expect(steps.getByRole("button", { name: "Next step" })).toBeDisabled();
});

test("the suggestion floats over the launcher; Esc closes only the pop-up, not Pay", async ({ page }) => {
  await openPay(page);
  const card = page.getByRole("dialog", { name: PROMPT_TITLE });
  await expect(card).toBeVisible();
  await expect(card).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
  await expect.poll(() => discoveryState(PAY_PROMPT_KEY)).toBe("deferred");
  // The Pay launcher behind it is still open.
  await expect(page.getByRole("dialog").first()).toBeVisible();
});

test("with Reduce Motion the clip never plays: its steps are stills to page through", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openPay(page);
  const card = page.getByRole("region", { name: PROMPT_TITLE });
  await expect(card.locator("video")).toHaveCount(0);
  const steps = card.getByRole("group", { name: /Classic opens on your financial dashboard/ });
  await expect(steps).toContainText("1 of 2: Classic opens on your dashboard");
  await steps.getByRole("button", { name: "Next step" }).click();
  await expect(steps).toContainText("2 of 2: Express opens on Pay");
  await expect(steps.getByRole("button", { name: "Next step" })).toBeDisabled();
});

test("Close waits a week: opening Pay again soon does not ask again", async ({ page }) => {
  await openPay(page);
  const card = page.getByRole("dialog", { name: PROMPT_TITLE });
  await card.getByRole("button", { name: "Close", exact: true }).click();
  await expect(card).toHaveCount(0);
  await expect.poll(() => discoveryState(PAY_PROMPT_KEY)).toBe("deferred");

  await page.keyboard.press("Escape");
  await openPay(page);
  // The launcher's own actions are there; the suggestion is not.
  await expect(page.getByRole("dialog").first().getByRole("button").first()).toBeVisible();
  await expect(page.getByRole("dialog", { name: PROMPT_TITLE })).toHaveCount(0);
});

test("Try it switches to Express, and Switch back restores Classic", async ({ page, context }) => {
  await openPay(page);
  const card = page.getByRole("dialog", { name: PROMPT_TITLE });
  await card.getByRole("button", { name: "Try it" }).click();
  await expect(card.getByRole("status")).toContainText("OneLedger will open on Pay from now on");
  await expect.poll(() => discoveryState(PAY_PROMPT_KEY)).toBe("completed");

  await card.getByRole("button", { name: "Switch back to Classic" }).click();
  await expect(card.getByRole("status")).toContainText("keep opening on your dashboard");
  await freshLaunch(context);
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
});

test("someone who already chose an experience is never asked", async ({ page }) => {
  await chooseExperience(page, "Express");
  const section = page.locator("#app-experience");
  await section.getByRole("radio", { name: /^Classic/ }).check();
  await expect(section.getByRole("status")).toContainText("OneLedger will open on Home");
  await openPay(page);
  await expect(page.getByRole("dialog", { name: PROMPT_TITLE })).toHaveCount(0);
});
