// Real web/lib read models against a real PostgREST that returns at most 1000
// rows. Run with ./run.sh.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { seedSpace } from "./seed.mjs";
import { sql, startGateway, token } from "./stack.mjs";

const SIZES = (process.env.ROWCAP_SIZES ?? "999,1000,1001,12345").split(",").map(Number);
let gateway, queries, transfers, session, spaces;

before(async () => {
  gateway = await startGateway();
  queries = await import("../../lib/queries.ts");
  transfers = await import("../../lib/queries/transfers.ts");
  session = await import("../../lib/mobile-session-context.ts");
  spaces = SIZES.map(seedSpace);
  sql("analyze");
});
after(() => gateway.close());

const as = (space, fn) => session.runWithMobileSession(
  token({ role: "authenticated", sub: space.userId, aal: "aal1" }), fn, space.workspaceId);

/** One subtest per size, so the failing size is named. */
function atEverySize(name, fn) {
  test(name, async (t) => {
    for (const space of spaces) await t.test(`n=${space.n}`, () => as(space, () => fn(space)));
  });
}

atEverySize("today's money out", async ({ expected }) => {
  const totals = await queries.getTodayTotals();
  // Everything but the unreviewed 9,999,999 pair's outgoing leg is dated today.
  assert.equal(totals.spentRwf, expected.food + expected.uncategorized - 9999999);
});

atEverySize("category totals", async ({ expected }) => {
  const { totals, truncated } = await queries.getCategoryTotalsComplete();
  assert.equal(truncated, false);
  assert.equal(totals.find((t) => t.category === "Food")?.totalRwf, expected.food);
});

atEverySize("uncategorised spending", async ({ expected, workspaceId }) => {
  const summary = await queries.getUncategorizedOutflowSummary(workspaceId);
  assert.deepEqual(summary, { count: expected.uncategorizedCount, totalRwf: expected.uncategorized });
});

atEverySize("category mappings screen", async ({ n, expected }) => {
  const rows = await queries.getCategoryMappings();
  const food = rows.find((r) => r.category === "Food");
  assert.deepEqual({ total: food?.totalRwf, count: food?.transactionCount }, { total: expected.food, count: n });
});

atEverySize("categorisation statistics", async ({ expected }) => {
  const insights = await queries.getCategorizationInsights();
  assert.equal(insights.totalTransactions, expected.allRows);
});

atEverySize("linked transfer list", async ({ n }) => {
  assert.equal((await transfers.getTransferLinks()).length, n);
});

atEverySize("transfer suggestions", async () => {
  const found = await transfers.getTransferCandidates();
  assert.deepEqual(found.map((c) => c.amountMinor), [9999999]);
});
