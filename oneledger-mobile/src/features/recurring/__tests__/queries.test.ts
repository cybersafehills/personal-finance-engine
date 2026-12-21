import { listRecurring } from "../queries";

// A tiny stand-in for the Supabase client: every chained call returns itself, and
// awaiting it gives the table's rows.
const mockTables: Record<string, unknown[]> = {};
jest.mock("@/api/supabase", () => ({
  supabase: {
    from: (table: string) => {
      const q: Record<string, unknown> = {};
      for (const m of ["select", "eq", "in", "order", "limit"]) q[m] = () => q;
      q.then = (resolve: (v: unknown) => unknown) => resolve({ data: mockTables[table] ?? [], error: null });
      return q;
    },
  },
}));
jest.mock("@/features/spaces/selected-space", () => ({ selectedWorkspaceId: () => "w1" }));

const row = (id: string, source: string | null) => ({
  id, name: id, direction: "out", amount_minor: 5000, amount_varies: false, currency: "RWF", account_id: null,
  counterparty_name: null, cadence: "monthly", interval_count: 1, anchor_date: "2026-01-01", next_due_date: "2027-01-01",
  ends_on: null, reminder_days_before: 1, status: "active", last_settled_on: null, last_settled_action: null, note: null,
  source_transaction_id: source, accounts: null,
});

describe("listRecurring", () => {
  it("keeps a source only when that payee can be paid again", async () => {
    mockTables.recurring_payments = [row("phone", "t1"), row("shop", "t2"), row("cash", "t3"), row("manual", null)];
    mockTables.transactions = [
      { id: "t1", transaction_type: "send_money", counterparty_reference: "250788123456", counterparty_name: "Amy" },
      { id: "t2", transaction_type: "merchant_payment", counterparty_reference: "123456", counterparty_name: null },
      { id: "t3", transaction_type: "cash_withdrawal", counterparty_reference: null, counterparty_name: null },
    ];
    const byId = Object.fromEntries((await listRecurring()).map((p) => [p.id, p.sourceTransactionId]));
    expect(byId).toEqual({ phone: "t1", shop: "t2", cash: null, manual: null });
  });
});
