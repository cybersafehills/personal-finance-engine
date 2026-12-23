import { applyServerPage, recordManualTransaction } from "@/offline/local-store";
import { openTestDb } from "@/offline/test-db";
import { serverTx } from "@/offline/test-fixtures";

import type { ManualTransactionArgs } from "../input";
import { findSimilarEntries } from "../similar";

let mockOnline: () => Promise<{ data: unknown; error: unknown }>;
const mockFilters: unknown[][] = [];

jest.mock("@/api/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      for (const name of ["select", "eq", "neq", "in", "gte"]) {
        chain[name] = (...args: unknown[]) => {
          mockFilters.push([name, ...args]);
          return chain;
        };
      }
      chain.lte = () => mockOnline();
      return chain;
    },
  },
}));

const args = (over: Partial<ManualTransactionArgs> = {}): ManualTransactionArgs => ({
  p_account_id: "acct-1",
  p_transaction_type: "merchant_payment",
  p_direction: "out",
  p_amount_minor: 5000,
  p_fee_minor: 0,
  p_occurred_at: "2026-08-10T10:00:00.000Z",
  p_counterparty_name: null,
  p_notes: null,
  ...over,
});

async function phoneWith(...rows: { id: string; at?: string; over?: Record<string, unknown> }[]) {
  const { db } = await openTestDb();
  await applyServerPage(
    db,
    "transactions",
    rows.map(({ id, at = "2026-08-10T09:57:00.000Z", over }) =>
      serverTx(id, at, {
        account_id: "acct-1", direction: "out", amount_rwf: 5000, source: "mtn_momo", status: "success",
        dedupe_state: "unique", occurred_at: at, ...over,
      })),
    "2026-08-10T10:00:00.000Z",
    { advanceCursor: false },
  );
  return db;
}
const ids = async (...input: Parameters<typeof findSimilarEntries>) => (await findSimilarEntries(...input)).map((e) => e.id);

beforeEach(() => {
  mockFilters.length = 0;
  mockOnline = async () => ({ data: [], error: null });
});

describe("findSimilarEntries on the phone's own copy", () => {
  it("finds the captured payment, nearest first", async () => {
    const db = await phoneWith({ id: "far", at: "2026-08-10T05:00:00.000Z" }, { id: "near" });
    expect(await ids(args(), db)).toEqual(["near", "far"]);
  });

  it("allows for a rough time on the same day, but not another day", async () => {
    const db = await phoneWith(
      { id: "same-day", at: "2026-08-09T22:30:00.000Z" }, // 00:30 on the 10th in Kigali
      { id: "day-before", at: "2026-08-09T20:00:00.000Z" },
    );
    expect(await ids(args({ p_occurred_at: "2026-08-10T20:00:00.000Z" }), db)).toEqual(["same-day"]);
  });

  it("ignores another amount, direction or account, failed payments and typed entries", async () => {
    const db = await phoneWith(
      { id: "amount", over: { amount_rwf: 5001 } },
      { id: "direction", over: { direction: "in" } },
      { id: "account", over: { account_id: "acct-2" } },
      { id: "failed", over: { status: "failed" } },
    );
    await recordManualTransaction(db, {
      args: args(),
      account: { id: "acct-1", name: "MoMo", workspaceId: "w1", currency: "RWF" },
      transactionId: "typed",
      opId: "op-1",
      nowIso: "2026-08-10T10:00:00.000Z",
    });
    expect(await ids(args(), db)).toEqual([]);
  });
});

describe("findSimilarEntries without the phone's own copy", () => {
  it("asks the server for the same account, direction and amount", async () => {
    mockOnline = async () => ({ data: [{ id: "s1", counterparty_name: "SHOP", source: "statement", occurred_at: "2026-08-10T00:00:00Z" }], error: null });
    expect(await findSimilarEntries(args(), null)).toEqual([
      { id: "s1", counterparty: "SHOP", source: "statement", occurredAt: "2026-08-10T00:00:00Z" },
    ]);
    expect(mockFilters).toEqual(expect.arrayContaining([
      ["eq", "account_id", "acct-1"], ["eq", "direction", "out"], ["eq", "amount_rwf", 5000], ["neq", "source", "manual"],
    ]));
  });

  it("never stops the save: an error, a lost connection or a slow answer means no warning", async () => {
    mockOnline = async () => ({ data: null, error: { message: "denied" } });
    expect(await findSimilarEntries(args(), null)).toEqual([]);
    mockOnline = () => Promise.reject(new Error("network"));
    expect(await findSimilarEntries(args(), null)).toEqual([]);
    jest.useFakeTimers();
    try {
      mockOnline = () => new Promise(() => undefined);
      const slow = findSimilarEntries(args(), null);
      await jest.advanceTimersByTimeAsync(4000);
      expect(await slow).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });
});
