import { expect, request as playwrightRequest, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

import { adminClient, ensureWorkspaceAndAccount, testUserId } from "./seed";
import { E2E_USER } from "./test-users";

// AI Insights names the AI company and asks before it can be turned on, on the
// website and through the mobile API (lib/ai/insights-consent.ts).

const BASE_URL = process.env.E2E_BASE_URL ?? "http://127.0.0.1:3417";
const NOTICE = "Share report figures with Anthropic?";

test.describe("AI Insights permission", () => {
  let previousPlan = "free";

  async function reset(plan: string) {
    const admin = adminClient();
    const { workspaceId } = await ensureWorkspaceAndAccount(admin);
    const userId = await testUserId(admin);
    await admin.from("report_preferences").delete().eq("workspace_id", workspaceId).eq("user_id", userId);
    await admin.auth.admin.updateUserById(userId, { user_metadata: { ai_insights_consent: null } });
    const { error } = await admin.from("workspace_plans").update({ plan }).eq("workspace_id", workspaceId);
    if (error) throw new Error(`could not set the plan: ${error.message}`);
  }

  test.beforeAll(async () => {
    const admin = adminClient();
    const { workspaceId } = await ensureWorkspaceAndAccount(admin);
    const { data } = await admin.from("workspace_plans").select("plan").eq("workspace_id", workspaceId).single();
    previousPlan = data?.plan ?? "free";
  });
  test.beforeEach(() => reset("household"));
  test.afterAll(() => reset(previousPlan));

  test("the website asks first, and Not now leaves it off", async ({ page }) => {
    await page.goto("/settings/reports");
    const box = page.getByRole("checkbox", { name: /AI commentary/ });
    await box.click();
    await expect(page.getByText(NOTICE)).toBeVisible();
    await expect(box).not.toBeChecked();
    await page.getByRole("button", { name: "Not now" }).click();
    await expect(page.getByText(NOTICE)).toBeHidden();
    await expect(box).not.toBeChecked();

    await box.click();
    await page.getByRole("button", { name: "Allow", exact: true }).click();
    await expect(box).toBeChecked();
    await page.getByRole("button", { name: /^Save/ }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.reload();
    await expect(box).toBeChecked();
  });

  test("the mobile API needs the yes, and a stored switch alone reads as off", async () => {
    const auth = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const { data } = await auth.auth.signInWithPassword(E2E_USER);
    const api = await playwrightRequest.newContext({
      baseURL: BASE_URL,
      storageState: { cookies: [], origins: [] },
      extraHTTPHeaders: { Authorization: `Bearer ${data.session!.access_token}` },
    });
    const path = "/api/mobile/reports/preferences";
    const read = async () => (await (await api.get(path)).json()).preferences;
    const save = async (extra: object) =>
      (await (await api.post(path, { data: { ...(await read()), ...extra } })).json()).result;

    // An app version that cannot ask: refused, and the rest of the form still saves.
    expect((await save({ includeAiAnalysis: true })).ok).toBe(false);
    expect((await save({ includeAiAnalysis: true, aiConsentProvider: "openai" })).ok).toBe(false);
    expect((await save({ generationTime: "06:30" })).ok).toBe(true);
    expect(await read()).toMatchObject({ includeAiAnalysis: false, generationTime: "06:30" });

    // Switched on in the database, but never agreed to.
    const admin = adminClient();
    const { workspaceId } = await ensureWorkspaceAndAccount(admin);
    await admin.from("report_preferences").update({ include_ai_analysis: true }).eq("workspace_id", workspaceId);
    expect((await read()).includeAiAnalysis).toBe(false);

    expect((await save({ includeAiAnalysis: true, aiConsentProvider: "anthropic" })).ok).toBe(true);
    expect((await read()).includeAiAnalysis).toBe(true);

    // The switch on its own, as the app saves it: nothing else in the form changes.
    const only = async (aiInsights: object) => (await (await api.post(path, { data: { aiInsights } })).json()).result;
    expect((await only({ on: false })).ok).toBe(true);
    expect(await read()).toMatchObject({ includeAiAnalysis: false, generationTime: "06:30" });
    // With no yes on record, only a yes to the company in use turns it on.
    await admin.auth.admin.updateUserById(await testUserId(admin), { user_metadata: { ai_insights_consent: null } });
    expect((await only({ on: true })).ok).toBe(false);
    expect((await only({ on: true, consentProvider: "openai" })).ok).toBe(false);
    expect((await only({ on: true, consentProvider: "anthropic" })).ok).toBe(true);
    expect(await read()).toMatchObject({ includeAiAnalysis: true, aiInsightsAvailable: true });
    expect((await api.post(path, { data: { aiInsights: { on: "yes" } } })).status()).toBe(400);

    // Off always works, whatever the plan.
    await admin.from("workspace_plans").update({ plan: "free" }).eq("workspace_id", workspaceId);
    expect((await only({ on: false })).ok).toBe(true);
    expect((await read()).includeAiAnalysis).toBe(false);
    await api.dispose();
  });
});
