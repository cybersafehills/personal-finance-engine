import { assert, assertEquals } from "jsr:@std/assert@1";
import { fetchBalanceBefore, heldBalanceFor, resolveBalanceScope } from "./household-balance.ts";
// As text: CI runs these tests without permission to read files.
import statements from "./statement-generation.ts" with { type: "text" };

type Result = { data: unknown; error: unknown };

function client(tables: Record<string, Result>, rpc?: Result) {
  const calls: unknown[][] = [];
  return {
    calls,
    from(table: string) {
      const chain = {
        select: () => chain,
        eq: () => chain,
        maybeSingle: () => Promise.resolve(tables[table]),
      };
      return chain;
    },
    rpc(name: string, args: unknown) {
      calls.push([name, args]);
      return Promise.resolve(rpc);
    },
  };
}

const household = { workspaces: { data: { kind: "household" }, error: null } };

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

Deno.test("a personal or organization report reads balances as before", async () => {
  for (const kind of ["personal", "organization"]) {
    const db = client({ workspaces: { data: { kind }, error: null } });
    assertEquals(await resolveBalanceScope(db as never, "w", "u"), { kind: "unrestricted" });
    assertEquals(db.calls.length, 0);
  }
});

Deno.test("a household report is limited to the person's balance-visible sources", async () => {
  const db = client(household, { data: ["s1"], error: null });
  assertEquals(await resolveBalanceScope(db as never, "w", "u"), { kind: "sources", sourceIds: ["s1"] });
  assertEquals(db.calls, [["balance_visible_source_ids_for_user", { p_workspace_id: "w", p_user_id: "u" }]]);
});

Deno.test("a household report shows no balance when it cannot tell what is allowed", async () => {
  const cases = [
    client(household, { data: [], error: null }),
    client(household, { data: null, error: { message: "x" } }),
    client({ workspaces: { data: null, error: { message: "x" } } }),
    client({ workspaces: { data: null, error: null } }),
  ];
  for (const db of cases) {
    assertEquals(await resolveBalanceScope(db as never, "w", "u"), { kind: "none" });
  }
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
