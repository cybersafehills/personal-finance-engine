import { assert, assertEquals } from "jsr:@std/assert@1";
import { fetchBalanceBefore, heldBalanceFor } from "./household-balance.ts";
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
