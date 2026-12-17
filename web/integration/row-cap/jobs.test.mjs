// The people list, and the balance reconciliation edge function run by Deno
// against the same API.
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { after, before, test } from "node:test";
import { seedSpace } from "./seed.mjs";
import { sql, startGateway, token } from "./stack.mjs";

const hasDeno = spawnSync("deno", ["--version"]).status === 0;
const num = (query) => Number(sql(query));
let gateway, directory, sessions, session, space;

before(async () => {
  gateway = await startGateway();
  directory = await import("../../lib/counterparties/directory-data.ts");
  sessions = await import("../../lib/supabase-session-server.ts");
  session = await import("../../lib/mobile-session-context.ts");
  space = seedSpace(6000);
  sql("analyze");
});
after(() => gateway.close());

test("the people list counts everyone past the row limit", async () => {
  sql(`with people as (
      insert into counterparties (workspace_id, display_name, kind, confidence)
      select '${space.workspaceId}', 'Person ' || i, 'person', 'high' from generate_series(1, 1300) i
      returning id),
    numbered as (select id, row_number() over () as n from people),
    txns as (select id, row_number() over (order by id) as n from transactions
              where workspace_id = '${space.workspaceId}' and category = 'Food' limit 1300)
    update transactions t set counterparty_id = p.id from txns x join numbered p using (n) where t.id = x.id`);
  const expected = num(`select count(distinct counterparty_id) from counterparty_summaries_v where workspace_id = '${space.workspaceId}'`);
  assert.ok(expected > 1000, `only ${expected} people seeded`);
  await session.runWithMobileSession(token({ role: "authenticated", sub: space.userId, aal: "aal1" }), async () => {
    const list = await directory.loadCounterpartyList(await sessions.supabaseSession(), space.workspaceId,
      { q: null, kind: null, limit: 10, offset: 0 });
    assert.equal(list.total, expected);
  });
});

test("balance reconciliation reaches the newest transaction and every account", { skip: !hasDeno }, async (t) => {
  // A quiet account whose rows are all older than the busy one's.
  const quiet = sql(`insert into accounts (name, provider, workspace_id) values ('Quiet', 'bank', '${space.workspaceId}') returning id`);
  sql(`update transactions set account_id = '${quiet}' where id in (select id from transactions
        where account_id = '${space.accountId}' and balance_after_rwf is not null order by occurred_at limit 3)`);
  const address = "127.0.0.1:56997";
  const env = { ...process.env, BALANCE_RECONCILIATION_ENABLED: "enabled", DENO_SERVE_ADDRESS: `tcp:${address}` };
  const job = spawn("deno", ["run", "--allow-net", "--allow-env", "--allow-read", "--no-lock",
    new URL("../../../supabase/functions/reconcile-balances/index.ts", import.meta.url).pathname], { env, stdio: "ignore" });
  t.after(() => job.kill());
  const call = async (body) => {
    for (let attempt = 0; ; attempt++) {
      try {
        const reply = await fetch(`http://${address}`, { method: "POST", body: JSON.stringify(body),
          headers: { authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } });
        return await reply.json();
      } catch (error) {
        if (attempt > 120) throw error;
        await new Promise((done) => setTimeout(done, 500));
      }
    }
  };

  const discovered = await call({ limit: 1000 });
  assert.equal(discovered.ok, true, JSON.stringify(discovered).slice(0, 500));
  const withRows = num("select count(distinct account_id) from transactions where account_id is not null");
  assert.equal(discovered.accounts, Math.min(withRows, 1000));

  assert.ok(num(`select count(*) from transactions where account_id = '${space.accountId}'`) > 5000);
  const reached = (order) => num(`select count(*) from balance_reconciliations where transaction_id =
    (select id from transactions where account_id = '${space.accountId}' and balance_after_rwf is not null
      and settlement_state = 'settled' and dedupe_state <> 'merged' order by occurred_at ${order}, id ${order} limit 1)`);
  assert.equal(reached("desc"), 1, "the newest transaction has no checkpoint");
});
