import { expect, type Page } from "@playwright/test";

/**
 * Selects "All accounts" on /reports/statements/new when the form offers it.
 *
 * Other specs can leave a financial_sources row in the shared database, which
 * makes the form default to that one (empty) account. The radio only renders
 * when a source exists, so its absence is valid, but only once the form itself
 * is on the page: count() does not wait, and the route streams in behind a
 * loading screen.
 */
export async function chooseAllAccounts(page: Page): Promise<void> {
  await expect(
    page.getByRole("button", { name: "Preview statement" }),
  ).toBeVisible();
  const all = page.getByRole("radio", { name: "All accounts (consolidated)" });
  if (await all.count()) await all.check();
}
