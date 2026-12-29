import { assert, assertEquals } from "jsr:@std/assert@1";
import { balanceFrom, fetchBalanceBefore, fetchReportBalance, heldBalanceFor } from "./household-balance.ts";
// As text: CI runs these tests without permission to read files.
import statements from "./statement-generation.ts" with { type: "text" };

type Result = { data: unknown; error: unknown };

function client(tables: Record<string, Result>) {
  return {
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve(tables[table]),
      };
      return chain;
    },
  };
}

Deno.test("a held balance is returned when the access rules allow it", async () => {
  const db = client({ transaction_balances: { data: { balance_after_rwf: 4200 }, error: null } });
  assertEquals(await heldBalanceFor(db as never, "t1"), 4200);
});

Deno.test("no held balance when the rules hide it or the lookup fails", async () => {
  const hidden = client({ transaction_balances: { data: null, error: null } });
  const failed = client({ transaction_balances: { data: null, error: { message: "x" } } });
  assertEquals(await heldBalanceFor(hidden as never, "t1"), null);
  assertEquals(await heldBalanceFor(failed as never, "t1"), null);
});

function reportQuery() {
  const calls: unknown[][] = [];
  const chain: Record<string, unknown> = {
    maybeSingle: () => Promise.resolve({ data: { balance_after_rwf: 900 }, error: null }),
  };
  for (const name of ["from", "select", "eq", "not", "neq", "lt", "in", "order", "limit"]) {
    chain[name] = (...args: unknown[]) => {
      calls.push([name, args[0], args[1]]);
      return chain;
    };
  }
  const used = (name: string) => calls.filter((call) => call[0] === name).map((call) => call.slice(1));
  return { db: chain as never, calls, used };
}

Deno.test("a report allowed no balance does not even ask for one", async () => {
  const q = reportQuery();
  assertEquals(await fetchBalanceBefore(q.db, "w", new Date(0), { kind: "none" }), null);
  assertEquals(q.calls, []);
});

Deno.test("a household report asks only about the allowed sources", async () => {
  const q = reportQuery();
  const scope = { kind: "sources" as const, sourceIds: ["s1"] };
  assertEquals(await fetchBalanceBefore(q.db, "w", new Date(0), scope), 900);
  assertEquals(q.used("from"), [["financial_activity_v", undefined]]);
  assertEquals(q.used("in"), [["financial_source_id", ["s1"]]]);
  assertEquals(q.used("eq"), [["workspace_id", "w"]]);
});

Deno.test("other reports read the transaction rows of that workspace", async () => {
  const q = reportQuery();
  assertEquals(await fetchBalanceBefore(q.db, "w", new Date(0), { kind: "unrestricted" }), 900);
  assertEquals(q.used("from"), [["transactions", undefined]]);
  assertEquals(q.used("in"), []);
  assertEquals(q.used("eq"), [["workspace_id", "w"]]);
});

// Saved statements are readable by every household member, so they must not
// contain a household balance until their read rule changes. They read the raw
// column, which is empty on household rows. Do not "fix" that on its own.
Deno.test("statements do not read held household balances", () => {
  const source: string = statements;
  assert(source.includes("fetchBalanceBefore"), "expected the statement generator's source");
  assert(!source.includes('from("financial_activity_v")'));
  assert(!source.includes('from("transaction_balances")'));
  assert(!source.includes("heldBalanceFor"));
});

const baseline = { amount: 31070, asOf: "2026-12-22T12:00:00Z", recordedAt: "2026-12-22T12:00:10Z" };
let effectId = 0;
const effect = (occurred_at: string, principal: number | null, over: Record<string, unknown> = {}) => ({
  id: `e${effectId++}`, occurred_at, created_at: occurred_at, principal_effect_rwf: principal, fee_effect_rwf: 0,
  settlement_state: "settled", affects_balance: true, ...over,
});

Deno.test("an entry added by hand after the last known balance changes the report's balance", () => {
  assertEquals(balanceFrom(baseline, [effect("2026-12-28T10:00:00Z", -700)]), { amountRwf: 30370, estimated: true });
  assertEquals(balanceFrom(baseline, []), { amountRwf: 31070, estimated: false });
});

Deno.test("the transaction that carried the balance is not counted twice", () => {
  const same = effect(baseline.asOf, 30000, { created_at: baseline.recordedAt });
  assertEquals(balanceFrom(baseline, [same]), { amountRwf: 31070, estimated: false });
});

Deno.test("unsettled activity leaves the last known balance as it was", () => {
  const rows = [effect("2026-12-28T11:00:00Z", -1000), effect("2026-12-28T12:00:00Z", null, { settlement_state: "pending" })];
  assertEquals(balanceFrom(baseline, rows), { amountRwf: 31070, estimated: false });
  assertEquals(balanceFrom(baseline, [effect("2026-12-28T11:00:00Z", null)]).amountRwf, 31070);
});

Deno.test("failed, reversed and not-counted rows do not move the balance", () => {
  const rows = [
    effect("2026-12-28T11:00:00Z", 0, { settlement_state: "failed", affects_balance: false }),
    effect("2026-12-28T11:00:01Z", -500, { settlement_state: "reversed" }),
    effect("2026-12-28T11:00:02Z", -500, { affects_balance: false }),
  ];
  assertEquals(balanceFrom(baseline, rows), { amountRwf: 31070, estimated: false });
});

/** The known balance first, then one page of later rows. */
function balanceQueries() {
  const calls: unknown[][] = [];
  const db = {
    from(table: string) {
      calls.push(["from", table]);
      let after = "";
      const chain: Record<string, unknown> = {
        maybeSingle: () => Promise.resolve({
          data: table === "balance_observations" ? null : {
            balance_after_rwf: 900, account_id: "a1", occurred_at: baseline.asOf, created_at: baseline.recordedAt,
          },
          error: null,
        }),
        then: (done: (page: unknown) => void) =>
          done({ data: after.startsWith("0000") ? [effect("2026-12-28T11:00:00Z", -100)] : [], error: null }),
      };
      for (const name of ["select", "eq", "not", "neq", "lt", "gte", "gt", "in", "order", "limit"]) {
        chain[name] = (...args: unknown[]) => {
          if (name === "gt") after = String(args[1]);
          calls.push([name, ...args]);
          return chain;
        };
      }
      return chain;
    },
  };
  return { db: db as never, calls, used: (name: string) => calls.filter((c) => c[0] === name).map((c) => c.slice(1)) };
}

Deno.test("a report allowed no balance reads nothing", async () => {
  const q = balanceQueries();
  assertEquals(await fetchReportBalance(q.db, "w", new Date(0), { kind: "none" }), { amountRwf: null, estimated: false });
  assertEquals(q.calls, []);
});

Deno.test("a household balance uses only the allowed sources, for the later entries too", async () => {
  const q = balanceQueries();
  const scope = { kind: "sources" as const, sourceIds: ["s1"] };
  assertEquals(await fetchReportBalance(q.db, "w", new Date("2026-12-29T00:00:00Z"), scope), { amountRwf: 800, estimated: true });
  const tables = q.used("from").map(([table]) => table);
  assertEquals(tables[0], "financial_activity_v");
  assert(!tables.includes("balance_observations"));
  assertEquals(q.used("in").length, tables.length);
  assert(q.used("in").every((args) => JSON.stringify(args) === '["financial_source_id",["s1"]]'));
});
