// One user (and so one personal Space) per size. `n` counted rows each of
// categorised and uncategorised spend, plus rows that must never be counted.
// Every expected figure is computed by the database itself.
import { randomUUID } from "node:crypto";
import { sql } from "./stack.mjs";

export function seedSpace(n) {
  const userId = randomUUID();
  sql(`insert into auth.users (id, email) values ('${userId}', '${userId}@row-cap.test');`);
  const workspaceId = sql(`select id from workspaces where created_by = '${userId}' and kind = 'personal';`);
  const [first, second] = [randomUUID(), randomUUID()];
  sql(`insert into accounts (id, name, provider, workspace_id) values
    ('${first}', 'Wallet', 'mtn_momo', '${workspaceId}'), ('${second}', 'Bank', 'bank', '${workspaceId}');`);

  // Rows sit just after the Kigali day starts, so "today", "this month" and
  // "this budget period" all contain them.
  const day = `(date_trunc('day', now() at time zone 'Africa/Kigali') at time zone 'Africa/Kigali')`;
  const columns = `(account_id, workspace_id, source, transaction_type, direction, status, currency, amount_rwf, fee_rwf,
     principal_effect_rwf, fee_effect_rwf, settlement_state, affects_balance, effect_reason, occurred_at,
     parser_version, category, balance_after_rwf)`;
  const rows = ({ category, count = n, direction = "out", currency = "RWF", state = "settled", account = first, at = `${day} + i * interval '1 millisecond'`, amount = "100 + i % 7" }) => {
    const sign = direction === "out" ? "-" : "";
    const effect = state === "settled" ? `${sign}(${amount})` : "0";
    return `insert into transactions ${columns}
      select '${account}', '${workspaceId}', 'manual', 'other', '${direction}', '${state === "settled" ? "success" : "failed"}', '${currency}',
        ${amount}, 0, ${effect}, 0, '${state}', ${state === "settled"}, 'row_cap_seed', ${at},
        'seed', ${category ? `'${category}'` : "null"}, 1000000
      from generate_series(1, ${count}) i`;
  };

  sql(`
    ${rows({ category: "Food" })};
    ${rows({ category: null })};
    -- never counted as RWF spending
    ${rows({ category: "Food", count: 3, currency: "USD" })};
    ${rows({ category: "Food", count: 3, state: "failed" })};
    ${rows({ category: "Food", count: 3, direction: "in" })};
    insert into transactions ${columns.replace(/\)$/, ", dedupe_state, merged_into_transaction_id)")}
      select '${first}', '${workspaceId}', 'manual', 'other', 'out', 'success', 'RWF', 5000, 0, -5000, 0, 'settled', true,
        'row_cap_seed', ${day} + interval '1 minute', 'seed', 'Food', 1000000, 'merged',
        (select id from transactions where workspace_id = '${workspaceId}' and category = 'Food' and direction = 'out' and currency = 'RWF' limit 1);
  `);

  // n linked self-transfers, then one unreviewed pair inserted last so an
  // unpaged read cannot reach it.
  sql(`
    ${rows({ category: null, account: first, amount: "700000 + i", at: `${day} - interval '3 days' + i * interval '1 second'` })};
    ${rows({ category: null, account: second, direction: "in", amount: "700000 + i", at: `${day} - interval '3 days' + i * interval '1 second' + interval '1 minute'` })};
    insert into transfer_links (workspace_id, out_transaction_id, in_transaction_id, status)
      select '${workspaceId}', o.id, x.id, 'linked' from transactions o join transactions x
        on x.workspace_id = o.workspace_id and x.direction = 'in' and x.amount_rwf = o.amount_rwf
      where o.workspace_id = '${workspaceId}' and o.direction = 'out' and o.amount_rwf > 700000;
    ${rows({ category: null, count: 1, account: first, amount: "9999999", at: `${day} - interval '2 days'` })};
    ${rows({ category: null, count: 1, account: second, direction: "in", amount: "9999999", at: `${day} - interval '2 days' + interval '1 minute'` })};
  `);

  const num = (query) => Number(sql(query));
  const counted = `workspace_id = '${workspaceId}' and currency = 'RWF' and settlement_state = 'settled' and dedupe_state <> 'merged'
    and id not in (select out_transaction_id from transfer_links where status = 'linked'
                   union all select in_transaction_id from transfer_links where status = 'linked')`;
  return {
    n, userId, workspaceId, accountId: first,
    expected: {
      food: num(`select sum(-principal_effect_rwf) from transactions where ${counted} and direction = 'out' and category = 'Food'`),
      uncategorizedCount: num(`select count(*) from transactions where ${counted} and direction = 'out' and category is null`),
      uncategorized: num(`select sum(-principal_effect_rwf) from transactions where ${counted} and direction = 'out' and category is null`),
      allRows: num(`select count(*) from transactions where workspace_id = '${workspaceId}'`),
      walletRows: num(`select count(*) from transactions where account_id = '${first}' and balance_after_rwf is not null`),
    },
  };
}
