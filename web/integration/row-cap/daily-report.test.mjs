// A whole daily report made from stored rows: the month's budget, the month so
// far and the balance, when an earlier day had no report of its own.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { createClient } from "@supabase/supabase-js";
import { sql, startGateway } from "./stack.mjs";

let gateway, reports, db;
before(async () => {
  gateway = await startGateway();
  reports = await import("../../lib/report-generation.ts");
  db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
});
after(() => gateway.close());

function seed() {
  const userId = randomUUID(), accountId = randomUUID();
  sql(`insert into auth.users (id, email) values ('${userId}', '${userId}@row-cap.test');`);
  const workspaceId = sql(`select id from workspaces where created_by = '${userId}' and kind = 'personal';`);
  sql(`insert into accounts (id, name, provider, workspace_id) values ('${accountId}', 'Wallet', 'mtn_momo', '${workspaceId}');`);
  const add = (at, principal, { fee = 0, balance = null, category = null, state = "settled" } = {}) => {
    const id = randomUUID();
    const counts = state === "settled";
    sql(`insert into transactions (id, account_id, workspace_id, source, transaction_type, direction, status, currency, amount_rwf, fee_rwf,
        principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason, occurred_at, parser_version, category, balance_after_rwf)
      values ('${id}', '${accountId}', '${workspaceId}', 'manual', 'other', '${principal > 0 ? "in" : "out"}', '${counts ? "success" : "reversed"}', 'RWF',
        ${Math.abs(principal)}, ${fee}, ${counts ? principal : 0}, ${counts ? -fee : 0}, '${state}', ${counts}, 'daily_report_test', '${at}', 'seed',
        ${category ? `'${category}'` : "null"}, ${balance ?? "null"});`);
  };
  add("2026-12-21T18:00:00Z", -1200, { fee: 80, balance: 2000 });
  add("2026-12-22T08:00:00Z", -900, { fee: 30, balance: 1070 });
  add("2026-12-22T12:00:00Z", 30000, { balance: 31070 });
  add("2026-12-28T10:00:00Z", -700, { category: "Food" });
  sql(`insert into budgets (workspace_id, name, currency, period_start, period_end, income_amount_minor,
        normalized_monthly_income_minor, normalized_annual_income_minor, income_frequency)
       values ('${workspaceId}', 'B', 'RWF', '2026-12-01', '2026-12-31', 100000, 100000, 1200000, 'monthly');
       insert into budget_allocations (budget_id, workspace_id, allocation_type, percentage, target_amount_minor)
       select b.id, b.workspace_id, t, 25, 25000 from budgets b, unnest(array['ESSENTIALS','INVESTING','EMERGENCY','WANTS']) t
        where b.workspace_id = '${workspaceId}';
       update budgets set status = 'active', activated_at = now() where workspace_id = '${workspaceId}';`);
  return { userId, workspaceId, accountId, add };
}

async function reportAt(space, now) {
  const outcome = await reports.generateDailyReportForCandidate(db, {
    id: randomUUID(), workspace_id: space.workspaceId, user_id: space.userId, timezone: "Africa/Kigali",
    generation_time: "06:00:00", delivery_email: null, include_ai_analysis: false, alert_large_transaction_rwf: null,
    alert_high_daily_spend_rwf: null, alert_elevated_fees_rwf: null, alert_low_balance_rwf: null,
    alert_sustained_negative_cashflow_days: null, alert_uncategorized_percent: null,
  }, new Date(now));
  assert.equal(outcome.status, "generated", JSON.stringify(outcome));
  return JSON.parse(sql(`select report_payload from report_runs where id = '${outcome.reportRunId}'`));
}

test("a report counts the month's income and spending, not only its own day's", async () => {
  const space = seed();
  const report = await reportAt(space, "2026-12-29T08:40:00Z");
  assert.equal(report.dateKey, "2026-12-28");
  const { openingBalanceRwf, closingBalanceRwf, moneySpentRwf, netMovementRwf, transactionCount } = report.financialSnapshot;
  assert.deepEqual({ openingBalanceRwf, closingBalanceRwf, moneySpentRwf, netMovementRwf, transactionCount },
    { openingBalanceRwf: 31070, closingBalanceRwf: 30370, moneySpentRwf: 700, netMovementRwf: -700, transactionCount: 1 });
  assert.equal(report.closingBalanceEstimated, true);
  assert.equal(report.forecast.monthToDateSpentRwf, 2910);
  assert.ok(report.forecast.projectedMonthEndSpendRwf >= 2910);
  const income = report.budget.alerts.find((a) => a.kind === "income_below_budget");
  assert.deepEqual([income.actualMinor, income.shortfallPercent], [30000, 70]);
  const uncategorized = report.budget.alerts.find((a) => a.kind === "uncategorized_spending");
  assert.deepEqual([uncategorized.count, uncategorized.totalMinor], [2, 2210]);
});

test("removed entries are in none of the next day's figures", async () => {
  const space = seed();
  space.add("2026-12-29T09:00:00Z", -5000, { fee: 50, state: "reversed" });
  space.add("2026-12-29T09:30:00Z", 8000, { state: "reversed" });
  const report = await reportAt(space, "2026-12-30T04:00:00Z");
  assert.equal(report.dateKey, "2026-12-29");
  assert.deepEqual([report.financialSnapshot.transactionCount, report.financialSnapshot.closingBalanceRwf], [0, 30370]);
  assert.equal(report.forecast.monthToDateSpentRwf, 2910);
  assert.deepEqual(report.categoryTotals, []);
});

test("a balance typed in later is the starting figure", async () => {
  const space = seed();
  sql(`insert into balance_observations (workspace_id, account_id, amount_minor, currency, as_of)
       values ('${space.workspaceId}', '${space.accountId}', 50000, 'RWF', '2026-12-27T10:00:00Z')`);
  const report = await reportAt(space, "2026-12-29T08:40:00Z");
  assert.deepEqual([report.financialSnapshot.openingBalanceRwf, report.financialSnapshot.closingBalanceRwf], [50000, 49300]);
});

test("a shared Space's report holds nothing of an account its reader may not see", async () => {
  const reader = randomUUID(), other = randomUUID(), workspaceId = randomUUID();
  sql(`insert into auth.users (id, email) values ('${reader}', '${reader}@row-cap.test'), ('${other}', '${other}@row-cap.test');
    insert into workspaces (id, kind, name, created_by) values ('${workspaceId}', 'household', 'Home', '${reader}');
    insert into workspace_memberships (workspace_id, user_id, role, status, joined_at) values
      ('${workspaceId}', '${reader}', 'owner', 'active', now()), ('${workspaceId}', '${other}', 'member', 'active', now())
      on conflict do nothing;`);
  const wallet = (owner, name, mode) => {
    const accountId = randomUUID(), sourceId = randomUUID();
    sql(`insert into accounts (id, name, provider, workspace_id) values ('${accountId}', '${name}', 'mtn_momo', '${workspaceId}');
      insert into financial_sources (id, owner_user_id, provider, source_type, display_name, currency${mode ? ", visibility_mode" : ""})
        values ('${sourceId}', '${owner}', 'mtn_momo', 'mobile_money', '${name}', 'RWF'${mode ? `, '${mode}'` : ""});`);
    return (at, effect, balance) => sql(`insert into transactions (account_id, workspace_id, financial_source_id, source, transaction_type,
        direction, status, currency, amount_rwf, fee_rwf, principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance,
        effect_reason, occurred_at, parser_version, category, balance_after_rwf)
      values ('${accountId}', '${workspaceId}', '${sourceId}', 'manual', 'other', '${effect > 0 ? "in" : "out"}', 'success', 'RWF',
        ${Math.abs(effect)}, 0, ${effect}, 0, 'settled', true, 'daily_report_test', '${at}', 'seed', 'Food', ${balance ?? "null"});`);
  };
  const mine = wallet(reader, "Mine"), hidden = wallet(other, "Private", "personal_only");
  mine("2026-12-22T10:00:00Z", -200, 5000);
  mine("2026-12-28T10:00:00Z", -300);
  hidden("2026-12-05T10:00:00Z", -70000);
  hidden("2026-12-23T10:00:00Z", -70000, 990000);
  hidden("2026-12-28T12:00:00Z", -70000);
  const report = await reportAt({ userId: reader, workspaceId }, "2026-12-29T08:40:00Z");
  const { openingBalanceRwf, closingBalanceRwf, moneySpentRwf, transactionCount } = report.financialSnapshot;
  assert.deepEqual({ openingBalanceRwf, closingBalanceRwf, moneySpentRwf, transactionCount },
    { openingBalanceRwf: 5000, closingBalanceRwf: 4700, moneySpentRwf: 300, transactionCount: 1 });
  assert.equal(report.forecast.monthToDateSpentRwf, 500);
  const spending = report.trends.find((t) => JSON.stringify(t).toLowerCase().includes("spen"));
  assert.ok(!JSON.stringify(report).includes("70000"), "a hidden amount reached the report");
  // Only the reader's first day counts as the start: 200 over six days.
  assert.ok(JSON.stringify(spending).includes(String(200 / 6)), JSON.stringify(spending));
});
