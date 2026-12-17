import { DESKTOP_LAYOUT, expect, test } from "./fixtures";
import {
  adminClient,
  cleanupImportArtifacts,
  cleanupSeededTransactions,
  ensureImportTargetSource,
  ensureWorkspaceAndAccount,
  seedTransaction,
} from "./seed";

// Motion feedback (docs/design/motion-system.md): each effect must report
// something that has really happened, and every gesture needs an alternative.

const TAG = "motion";
const GOAL = "E2E Motion Goal";

async function wipe() {
  const admin = adminClient();
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);
  // A confirmed category leaves a history row, which blocks deleting its transaction.
  const { data: seeded } = await admin
    .from("transactions")
    .select("id")
    .eq("parser_version", `e2e-seed:${TAG}`);
  await admin
    .from("transaction_category_history")
    .delete()
    .in("transaction_id", (seeded ?? []).map((t) => t.id));
  await cleanupSeededTransactions(TAG, admin);
  const { count } = await admin
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("parser_version", `e2e-seed:${TAG}`);
  expect(count, "seeded transactions must not leak into other specs").toBe(0);
  await admin.from("statements").delete().eq("workspace_id", workspaceId);
  await admin.from("financial_goals").delete().eq("workspace_id", workspaceId).eq("name", GOAL);
}

async function seedSuggestion(counterpartyName: string) {
  const admin = adminClient();
  const id = await seedTransaction({ tag: TAG, counterpartyName }, admin);
  const { error } = await admin
    .from("transactions")
    .update({ category_decision_status: "suggested", suggested_category: "Food" })
    .eq("id", id);
  if (error) throw error;
  return id;
}

test.beforeEach(wipe);
test.afterAll(wipe);

test("an inbox item says Saved only once the server has it, then leaves", async ({ page }) => {
  const first = await seedSuggestion("Motion Cafe One");
  await seedSuggestion("Motion Cafe Two");
  await page.goto("/inbox");

  const one = page.getByRole("listitem").filter({ hasText: "Motion Cafe One" });
  const two = page.getByRole("listitem").filter({ hasText: "Motion Cafe Two" });

  await one.getByRole("button", { name: /^(Confirm|Accept|Use)/ }).first().click();
  await expect(one.getByText("Saved", { exact: true })).toBeVisible();
  const { data } = await adminClient()
    .from("transactions")
    .select("category_decision_status")
    .eq("id", first)
    .single();
  expect(data?.category_decision_status).toBe("confirmed");

  await expect(one).toHaveCount(0);
  await expect(two).toBeVisible();
  // Keyboard users carry on at a neighbouring item, not at the top of the page.
  expect(
    await page.evaluate(() => Boolean(document.activeElement?.closest("[data-inbox]"))),
  ).toBe(true);
});

test("an inbox item whose save fails stays, with the reason and no Saved", async ({ page }) => {
  await seedSuggestion("Motion Cafe Stale");
  await page.goto("/inbox");
  const item = page.getByRole("listitem").filter({ hasText: "Motion Cafe Stale" });
  const confirm = item.getByRole("button", { name: /^Confirm/ });
  await expect(confirm).toBeVisible();
  // The connection drops while saving. (Changing the row instead would not do:
  // live sync rightly removes an item that was settled elsewhere.)
  await page.route("**/inbox", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback());

  await confirm.click();
  await expect(item.getByRole("alert")).toBeVisible();
  await expect(confirm).toBeEnabled();
  await expect(item.getByText("Saved", { exact: true })).toHaveCount(0);
});

test("making an account private asks in the page, with Cancel focused", async ({ page }) => {
  const admin = adminClient();
  const { sourceId } = await ensureImportTargetSource(admin);
  const set = (visibility_mode: string) =>
    admin.from("financial_sources").update({ visibility_mode }).eq("id", sourceId);
  const { error } = await set("share_account");
  if (error) throw error;
  try {
    await page.goto("/settings/sources");
    const trigger = page.getByRole("button", { name: "Make private" });
    await trigger.click();
    const panel = page.getByRole("alertdialog", { name: "Make this account private?" });
    await expect(panel.getByRole("button", { name: "Cancel" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();

    await trigger.click();
    await panel.getByRole("button", { name: "Make private" }).click();
    await expect(page.getByRole("button", { name: "Make private" })).toHaveCount(0);
    await expect.poll(async () => {
      const { data } = await admin
        .from("financial_sources")
        .select("visibility_mode")
        .eq("id", sourceId)
        .single();
      return data?.visibility_mode;
    }).toBe("personal_only");
    await expect(panel).toHaveCount(0);
  } finally {
    await cleanupImportArtifacts(admin);
  }
});

test("deleting a statement needs a full hold, inside the page", async ({ page }) => {
  await seedTransaction({ tag: TAG, counterpartyName: "Motion Shop" });
  let dialogs = 0;
  page.on("dialog", (d) => {
    dialogs += 1;
    return d.dismiss();
  });

  await page.goto("/reports/statements/new");
  const all = page.getByRole("radio", { name: "All accounts (consolidated)" });
  if (await all.count()) await all.check();
  await page.getByLabel("Statement period").selectOption("this_month");
  await page.getByRole("button", { name: "Preview statement" }).click();
  await page.getByRole("button", { name: "Generate statement" }).click();
  await expect(page).toHaveURL(/\/reports\/statements\/[0-9a-f-]{36}$/);

  const trigger = page.getByRole("button", { name: "Delete", exact: true });
  await trigger.click();
  const panel = page.getByRole("alertdialog", { name: "Delete this statement?" });
  await expect(panel).toBeVisible();

  // Escape backs out and gives focus back to the button that opened it.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // A short press is not a confirmation.
  await trigger.click();
  const hold = panel.getByRole("button", { name: /Hold to/ });
  await hold.click({ delay: 300 });
  await page.waitForTimeout(1500);
  await expect(page).toHaveURL(/\/reports\/statements\/[0-9a-f-]{36}$/);

  await hold.click({ delay: 1500 });
  await expect(page).toHaveURL(/\/reports\/statements$/);
  expect(dialogs).toBe(0);
});

test("Goal reached appears when a saved contribution crosses the target, not on later visits", async ({ page }) => {
  const admin = adminClient();
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);
  const { data: goal, error } = await admin
    .from("financial_goals")
    .insert({
      workspace_id: workspaceId,
      goal_type: "general_savings",
      name: GOAL,
      currency: "RWF",
      target_amount_minor: 1000,
    })
    .select("id")
    .single();
  if (error) throw error;

  await page.goto(`/budgets/goals/${goal.id}`);
  const reached = page.getByText("Goal reached", { exact: true });
  const add = async (amount: string) => {
    await page.getByLabel("Amount").fill(amount);
    await page.getByRole("button", { name: "Add contribution" }).click();
  };

  // 99.6% rounds to 100% on screen but is not the goal.
  await add("996");
  await expect(page.getByText(/996 RWF of/)).toBeVisible();
  await expect(reached).toHaveCount(0);

  await add("4");
  await expect(reached).toBeVisible();
  await page.reload();
  await expect(page.getByText(/1,000 RWF of/)).toBeVisible();
  await expect(reached).toHaveCount(0);
});

test("a contribution typed before the page finishes loading is kept and saved", async ({ page }) => {
  const admin = adminClient();
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);
  const { data: goal, error } = await admin
    .from("financial_goals")
    .insert({
      workspace_id: workspaceId,
      goal_type: "general_savings",
      name: GOAL,
      currency: "RWF",
      target_amount_minor: 1000,
    })
    .select("id")
    .single();
  if (error) throw error;

  // Hold back the page's code, as a slow connection does, until the amount is typed.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/budgets/goals/${goal.id}`, { waitUntil: "commit" });
  await page.getByLabel("Amount").fill("250");
  release();
  await page.waitForLoadState("load");
  await expect(page.getByLabel("Amount")).toHaveValue("250");
  await page.getByRole("button", { name: "Add contribution" }).click();
  await expect(page.getByText(/250 RWF of/)).toBeVisible();
});

test("the tab highlight slides, and is gone at rest", async ({ page, isMobile }) => {
  test.skip(isMobile, DESKTOP_LAYOUT);
  await page.goto("/");
  const nav = page.locator("header").getByRole("navigation", { name: "Primary" });
  const pill = nav.locator("> span[aria-hidden]");
  await expect(pill).toHaveCSS("opacity", "0");
  const slid = pill.evaluate((el) =>
    new Promise<boolean>((resolve) => {
      const end = performance.now() + 10_000;
      const look = () => {
        if (el.getAnimations().length > 0) resolve(true);
        else if (performance.now() > end) resolve(false);
        else requestAnimationFrame(look);
      };
      look();
    })
  );
  await nav.getByRole("link", { name: "Transactions" }).click();
  expect(await slid).toBe(true);
  await expect(nav.getByRole("link", { name: "Transactions" })).toHaveAttribute("aria-current", "page");
  await expect(pill).toHaveCSS("opacity", "0");
});

test.describe("with reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("a sheet opens and closes without moving", async ({ page }) => {
    await page.goto("/");
    const more = page.getByRole("button", { name: "More" }).filter({ visible: true });
    await more.click();
    const sheet = page.getByRole("dialog", { name: "More" });
    await expect(sheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(more).toBeFocused();
  });
});
