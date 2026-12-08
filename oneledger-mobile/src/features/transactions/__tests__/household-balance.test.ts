import { getCurrentBalance, getTransactionById } from "../queries";

// A household transaction keeps its balance off the row (20270204000000), so
// readers must take it from the view or from transaction_balances, both of
// which apply the signed-in person's own access rules.
let mockTables: Record<string, { data: unknown; error: unknown }> = {};
const mockFrom: string[] = [];
jest.mock("@/api/supabase", () => ({
  supabase: {
    from: (table: string) => {
      mockFrom.push(table);
      const result = () => Promise.resolve(mockTables[table] ?? { data: null, error: null });
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "neq", "not", "order", "limit"]) chain[method] = () => chain;
      chain.maybeSingle = result;
      chain.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => result().then(resolve, reject);
      return chain;
    },
  },
}));
jest.mock("@/offline/runtime", () => ({ readableDb: () => null }));

beforeEach(() => {
  mockTables = {};
  mockFrom.length = 0;
});

it("reads the latest balance from the view that adds household balances back", async () => {
  mockTables.financial_activity_v = {
    data: [{ balance_after_rwf: 4200, occurred_at: "2026-12-08T10:00:00Z", direction: "out", principal_effect_rwf: -100 }],
    error: null,
  };
  await expect(getCurrentBalance("w1")).resolves.toMatchObject({ amountRwf: 4200 });
  expect(mockFrom).toEqual(["financial_activity_v"]);
});

it("adds the held balance to a household transaction for someone allowed to see it", async () => {
  mockTables.transactions = { data: { id: "t1", balance_after_rwf: null }, error: null };
  mockTables.transaction_balances = { data: { balance_after_rwf: 4200 }, error: null };
  await expect(getTransactionById("t1")).resolves.toMatchObject({ id: "t1", balance_after_rwf: 4200 });
});

it("shows no balance when the access rules return none", async () => {
  mockTables.transactions = { data: { id: "t1", balance_after_rwf: null }, error: null };
  mockTables.transaction_balances = { data: null, error: null };
  await expect(getTransactionById("t1")).resolves.toMatchObject({ balance_after_rwf: null });
});

it("still shows the transaction when the balance lookup fails", async () => {
  mockTables.transactions = { data: { id: "t1", balance_after_rwf: null }, error: null };
  mockTables.transaction_balances = { data: null, error: { message: "unavailable" } };
  await expect(getTransactionById("t1")).resolves.toMatchObject({ id: "t1", balance_after_rwf: null });
});

it("does not look further when the row carries its own balance", async () => {
  mockTables.transactions = { data: { id: "t1", balance_after_rwf: 90 }, error: null };
  await expect(getTransactionById("t1")).resolves.toMatchObject({ balance_after_rwf: 90 });
  expect(mockFrom).toEqual(["transactions"]);
});
