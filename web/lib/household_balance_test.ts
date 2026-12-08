import { assert, assertEquals } from "jsr:@std/assert@1";
import { heldBalanceFor, resolveBalanceScope } from "./household-balance.ts";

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

// Saved statements are readable by every household member, so they must not
// contain a household balance until their read rule changes. They read the raw
// column, which is empty on household rows. Do not "fix" that on its own.
Deno.test("statements do not read held household balances", async () => {
  const source = await Deno.readTextFile(new URL("./statement-generation.ts", import.meta.url));
  assert(!source.includes('from("financial_activity_v")'));
  assert(!source.includes('from("transaction_balances")'));
  assert(!source.includes("heldBalanceFor"));
});
