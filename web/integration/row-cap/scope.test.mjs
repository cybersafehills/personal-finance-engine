// Isolation between Spaces and users, date boundaries, writes that land while a
// read is being paged, and the report, export, insight and statement paths.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { seedSpace } from "./seed.mjs";
import { sql, startGateway, token } from "./stack.mjs";

const N = Number(process.env.ROWCAP_SCOPE_N ?? 2500);
const HOUSEHOLD_ROWS = 1200;
const num = (query) => Number(sql(query));
let gateway, queries, session, me, stranger, household, privateSource, lib;

before(async () => {
  gateway = await startGateway();
  queries = await import("../../lib/queries.ts");
  session = await import("../../lib/mobile-session-context.ts");
  lib = {
    reports: await import("../../lib/report-generation.ts"),
    account: await import("../../lib/account-data.ts"),
    insights: await import("../../lib/insights/insights-data.ts"),
    insightsPage: await import("../../lib/insights/insights-page-data.ts"),
    integrations: await import("../../lib/integrations/queries.ts"),
    statements: await import("../../lib/statement-generation.ts"),
  };
  me = seedSpace(N);
  stranger = seedSpace(1100);
  household = seedHousehold(me.userId);
  privateSource = seedPrivateMember(household, stranger.userId);
  sql("analyze");
});
after(() => gateway.close());

/** A second Space of the same user, with its own money. */
function seedHousehold(userId) {
  const workspaceId = randomUUID();
  const accountId = randomUUID();
  const sourceId = randomUUID();
  sql(`
    insert into workspaces (id, kind, name, created_by) values ('${workspaceId}', 'household', 'Home', '${userId}');
    insert into workspace_memberships (workspace_id, user_id, role, status, joined_at)
      values ('${workspaceId}', '${userId}', 'owner', 'active', now()) on conflict do nothing;
    insert into accounts (id, name, provider, workspace_id) values ('${accountId}', 'Home wallet', 'mtn_momo', '${workspaceId}');
    insert into financial_sources (id, owner_user_id, provider, source_type, display_name, currency)
      values ('${sourceId}', '${userId}', 'mtn_momo', 'mobile_money', 'Home wallet', 'RWF');
  `);
  const day = `(date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali')`;
  for (const [direction, effect] of [["out", "-7"], ["in", "11"]]) {
    insert({ workspaceId, accountId, sourceId, direction, effect, count: HOUSEHOLD_ROWS, category: "'Food'",
      at: `${day} + i * interval '1 millisecond'` });
  }
  return { workspaceId, accountId, sourceId };
}

/** Another member's account in the household that they have not shared. */
function seedPrivateMember(home, userId) {
  const sourceId = randomUUID();
  const accountId = randomUUID();
  sql(`
    insert into workspace_memberships (workspace_id, user_id, role, status, joined_at)
      values ('${home.workspaceId}', '${userId}', 'member', 'active', now());
    insert into accounts (id, name, provider, workspace_id) values ('${accountId}', 'Private', 'bank', '${home.workspaceId}');
    insert into financial_sources (id, owner_user_id, provider, source_type, display_name, currency, visibility_mode)
      values ('${sourceId}', '${userId}', 'bank', 'bank_account', 'Private', 'RWF', 'personal_only');
  `);
  insert({ workspaceId: home.workspaceId, accountId, sourceId, effect: "-1000", count: 1100, category: "'Food'",
    at: "now() - interval '1 second'" });
  return sourceId;
}

/** `count` settled rows; `effect` is the signed amount on the balance. */
function insert({ workspaceId, accountId, direction = "out", effect = "-100", currency = "RWF", count = 1,
  category = "null", at, id = "gen_random_uuid()", sourceId = null }) {
  sql(`insert into transactions (id, account_id, workspace_id, source, transaction_type, direction, status, currency,
      amount_rwf, fee_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason,
      occurred_at, parser_version, category, balance_after_rwf, financial_source_id)
    select ${id}, '${accountId}', '${workspaceId}', 'manual', 'other', '${direction}', 'success', '${currency}',
      abs(${effect}), 0, ${effect}, 0, 'settled', true, 'row_cap_seed', ${at}, 'seed', ${category}, 1000000, ${sourceId ? `'${sourceId}'` : "null"}
    from generate_series(1, ${count}) i`);
}

const asMe = (workspaceId, fn) => session.runWithMobileSession(
  token({ role: "authenticated", sub: me.userId, aal: "aal1" }), fn, workspaceId);
const service = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } });
const kigaliToday = () => sql("select (now() at time zone 'Africa/Kigali')::date");
const addDays = (key, days) => new Date(Date.parse(`${key}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
/** Settled, unmerged, unlinked rows of one Space. */
const counted = (workspaceId) => `workspace_id = '${workspaceId}' and settlement_state = 'settled' and dedupe_state <> 'merged'
  and financial_source_id is distinct from '${privateSource}'
  and id not in (select out_transaction_id from transfer_links where status = 'linked'
                 union all select in_transaction_id from transfer_links where status = 'linked')`;
const rwfSum = (workspaceId, direction, extra = "true") => num(`select coalesce(sum(abs(principal_effect_rwf)), 0)
  from transactions where ${counted(workspaceId)} and currency = 'RWF' and direction = '${direction}' and ${extra}`);

test("every member of a shared Space can select it, and only members", async () => {
  for (const userId of [me.userId, stranger.userId]) {
    await session.runWithMobileSession(token({ role: "authenticated", sub: userId, aal: "aal1" }), async () => {
      assert.equal(await queries.getActiveWorkspaceId(), household.workspaceId);
    }, household.workspaceId);
  }
  await asMe(stranger.workspaceId, async () => {
    assert.equal(await queries.getActiveWorkspaceId(), me.workspaceId);
  });
});

test("each Space is totalled on its own, and another user's rows never appear", async () => {
  for (const workspaceId of [me.workspaceId, household.workspaceId]) {
    await asMe(workspaceId, async () => {
      const life = await queries.getLifetimeFlowTotals();
      assert.equal(life.sentRwf, rwfSum(workspaceId, "out"));
      assert.equal(life.receivedRwf, rwfSum(workspaceId, "in"));
    });
  }
  // Asking for a Space the caller does not belong to never returns its money.
  await asMe(stranger.workspaceId, async () => {
    const life = await queries.getLifetimeFlowTotals().catch(() => ({ sentRwf: 0, receivedRwf: 0 }));
    assert.notEqual(life.sentRwf, rwfSum(stranger.workspaceId, "out"));
  });
});

test("currencies stay separate past the row limit", async () => {
  insert({ workspaceId: household.workspaceId, accountId: household.accountId, sourceId: household.sourceId, currency: "USD", effect: "-3",
    count: 1500, at: "now() - interval '5 days'" });
  await asMe(household.workspaceId, async () => {
    const { byCurrency } = await queries.getLifetimeFlowTotals();
    const of = (currency) => byCurrency.find((row) => row.currency === currency);
    assert.equal(of("USD")?.sentMinor, 4500);
    assert.equal(of("RWF")?.sentMinor, 7 * HOUSEHOLD_ROWS);
  });
});

test("household breakdown and variable income stay inside their Space", async () => {
  await asMe(household.workspaceId, async () => {
    const breakdown = await queries.getHouseholdSpendingBreakdown();
    assert.equal(breakdown?.totalMinor, 7 * HOUSEHOLD_ROWS);
  });
  const lastMonth = addDays(`${kigaliToday().slice(0, 7)}-01`, -1).slice(0, 7);
  for (const [workspace, amount] of [[household, "13"], [me, "17"]]) {
    insert({ workspaceId: workspace.workspaceId, accountId: workspace.accountId, sourceId: workspace.sourceId, direction: "in", effect: amount,
      count: 1300, at: `'${lastMonth}-15T10:00:00+02:00'::timestamptz + i * interval '1 second'` });
  }
  await asMe(household.workspaceId, async () => {
    const months = await queries.getVariableIncomeMonths("RWF", 3);
    const rows = months.flatMap((month) => month.transactions);
    assert.deepEqual({ count: rows.length, total: rows.reduce((sum, row) => sum + row.amountMinor, 0) },
      { count: 1300, total: 13 * 1300 });
  });
});

// Separately: together, as many deletes as inserts would leave an offset
// reader's positions unchanged and hide both faults.
const writes = {
  // Rows already read go away, so an offset reader skips as many unread ones.
  "rows deleted": () => sql(`delete from transactions where id in (select id from transactions
      where ${counted(me.workspaceId)} and currency = 'RWF' and direction = 'out'
        and not exists (select 1 from transaction_splits s where s.transaction_id = transactions.id)
        and id not in (select merged_into_transaction_id from transactions where merged_into_transaction_id is not null)
      order by id limit 40)`),
  // Rows appear behind the cursor, so an offset reader reads some twice.
  "rows inserted": () => {
    for (let i = 0; i < 40; i++) {
      insert({ workspaceId: me.workspaceId, accountId: me.accountId, at: "now()",
        // Lower than any random id, and new on every run of the suite.
        id: `('00000000-0000-0000-0000-' || substr(md5(random()::text), 1, 12))::uuid` });
    }
  },
};
for (const [what, write] of Object.entries(writes)) {
  test(`${what} during a paged read neither repeat nor drop a row`, async () => {
    await asMe(me.workspaceId, async () => {
      const original = rwfSum(me.workspaceId, "out");
      let wrote = false;
      gateway.afterResponse((url) => url.includes("financial_activity_v"), () => { write(); wrote = true; });
      const life = await queries.getLifetimeFlowTotals();
      assert.equal(wrote, true);
      // Exactly the rows that existed when the read began.
      assert.equal(life.sentRwf, original);
      assert.equal((await queries.getLifetimeFlowTotals()).sentRwf, rwfSum(me.workspaceId, "out"));
    });
  });
}

test("budget actuals include both ends of the period and nothing outside it", async () => {
  const today = kigaliToday();
  const start = addDays(today, -40), end = addDays(today, -20);
  const at = (key, time) => `'${key}T${time}+02:00'::timestamptz`;
  const boundary = [[at(start, "00:00:00.000"), 1], [at(end, "23:59:59.999"), 2],
    [at(addDays(start, -1), "23:59:59.999"), 400], [at(addDays(end, 1), "00:00:00.000"), 800]];
  for (const [when, amount] of boundary) {
    insert({ workspaceId: household.workspaceId, accountId: household.accountId, sourceId: household.sourceId, effect: `-${amount}`, at: when });
  }
  insert({ workspaceId: household.workspaceId, accountId: household.accountId, sourceId: household.sourceId, effect: "-5", count: 1100,
    at: `${at(start, "12:00:00.000")} + i * interval '1 second'` });
  await asMe(household.workspaceId, async () => {
    const actuals = await queries.getBudgetActuals({
      id: randomUUID(), workspace_id: household.workspaceId, currency: "RWF", period_start: start,
      period_end: end, status: "active", normalized_monthly_income_minor: 0, allocations: [],
    });
    assert.deepEqual({ count: actuals.uncategorizedCount, total: actuals.uncategorizedMinor },
      { count: 1102, total: 3 + 5 * 1100 });
  });
});

test("report budget section applies every split", async () => {
  const workspaceId = household.workspaceId;
  const today = kigaliToday();
  sql(`insert into budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor,
        normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency)
       values ('${workspaceId}', 'B', 'RWF', '${addDays(today, -1)}', '${addDays(today, 1)}', 1000000, 1000000, 12000000, 'monthly');
       insert into budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor)
       select b.id, b.workspace_id, t, 25, 250000 from budgets b, unnest(array['ESSENTIALS','INVESTING','EMERGENCY','WANTS']) t
        where b.workspace_id = '${workspaceId}';
       update budgets set status = 'active', activated_at = now() where workspace_id = '${workspaceId}';
       insert into transaction_splits (transaction_id, workspace_id, allocation_type, amount_minor)
       select id, workspace_id, 'WANTS', 7 from transactions
        where workspace_id = '${workspaceId}' and direction = 'out' and currency = 'RWF' and principal_effect_rwf = -7;`);
  const rows = JSON.parse(sql(`select json_agg(t) from (select id, direction, category, principal_effect_rwf, fee_effect_rwf, occurred_at
    from transactions where workspace_id = '${workspaceId}' and currency = 'RWF' and principal_effect_rwf = -7) t`));
  const section = await lib.reports.computeBudgetSection(service(), workspaceId, async () => rows, today, "Africa/Kigali");
  const wants = section.allocations.find((a) => a.allocationType === "WANTS" || a.allocation_type === "WANTS");
  assert.equal(Number(wants.actualMinor ?? wants.actual_minor), 7 * HOUSEHOLD_ROWS);
});

test("account export holds the newest transactions of every Space the user can read", async () => {
  await asMe(me.workspaceId, async () => {
    const mine = `workspace_id in ('${me.workspaceId}', '${household.workspaceId}')
      and financial_source_id is distinct from '${privateSource}'`;
    const readable = num(`select count(*) from transactions where ${mine}`);
    assert.ok(readable > 10000, "the seed must pass the export cap");
    const data = await lib.account.assembleAccountDataExport();
    assert.equal(data.transactions.length, 10000);
    assert.equal(data.transactionsTruncatedAt, 10000);
    assert.equal(new Set(data.transactions.map((t) => t.id)).size, 10000);
    assert.equal(data.transactions.some((t) => t.workspace_id === stranger.workspaceId), false);
    assert.equal(data.transactions.some((t) => t.financial_source_id === privateSource), false);
    const oldestKept = data.transactions.at(-1).occurred_at;
    const newer = num(`select count(*) from transactions where ${mine} and occurred_at > '${oldestKept}'`);
    assert.ok(newer < 10000, `${newer} rows are newer than the oldest one exported`);
  });
});

test("insights and import matching see every row of the range", async () => {
  const from = "2000-01-01T00:00:00Z", to = "2100-01-01T00:00:00Z";
  const workspaceId = me.workspaceId;
  const unmerged = num(`select count(*) from transactions where workspace_id = '${workspaceId}' and dedupe_state <> 'merged'`);
  await asMe(workspaceId, async () => {
    const { facts, truncated } = await lib.insights.fetchInsightFacts(workspaceId, from, to);
    assert.deepEqual({ count: facts.length, truncated }, { count: unmerged, truncated: false });
    const page = await lib.insightsPage.loadInsightsDataset({ workspaceId }, from, to);
    assert.equal(page.ok, true);
    const excluded = Object.values(page.data.excluded).reduce((a, b) => a + b, 0);
    assert.equal(page.data.facts.length + excluded, unmerged);
    assert.equal((await lib.integrations.getMatchCandidateTransactions(from, to)).length, unmerged);
  });
});

test("statement preview totals every row in the period", async () => {
  const workspaceId = household.workspaceId;
  const today = kigaliToday();
  const where = `workspace_id = '${workspaceId}' and currency = 'RWF' and settlement_state = 'settled' and dedupe_state <> 'merged'
    and financial_source_id is distinct from '${privateSource}'
    and occurred_at >= '${today}T00:00:00+02:00' and occurred_at < '${addDays(today, 1)}T00:00:00+02:00'`;
  const expected = { count: num(`select count(*) from transactions where ${where}`),
    debits: num(`select sum(abs(principal_effect_rwf)) from transactions where ${where} and direction = 'out'`) };
  assert.ok(expected.count > 2000);
  await asMe(workspaceId, async () => {
    const outcome = await lib.statements.previewStatement({ statementType: "standard", clientToken: randomUUID(),
      sourceIds: [], preset: "custom", fromDateKey: today, toDateKey: today, timezone: "Africa/Kigali" });
    assert.equal(outcome.ok, true, JSON.stringify(outcome));
    const totals = outcome.preview.totals;
    assert.deepEqual({ count: totals.transactionCount, debits: totals.totalDebitsMinor }, expected);
  });
});
