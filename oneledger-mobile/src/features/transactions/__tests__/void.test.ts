import { getCurrentBalance, getTransactions } from "../queries";
import { correctionDraft, getVoidState, restoreTransaction, voidTransaction } from "../void";
import { applyServerPage, recordManualTransaction } from "@/offline/local-store";
import { setOfflineRuntime, subscribeRuntime } from "@/offline/runtime";
import { openTestDb } from "@/offline/test-db";
import { ACCOUNT, args, serverTx } from "@/offline/test-fixtures";

const mockRpc = jest.fn();
const mockRow = jest.fn();
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...a: unknown[]) => mockRpc(...a),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => mockRow() }) }) }),
    auth: { getUser: async () => ({ data: { user: { id: "me" } } }) },
  },
}));

const before = serverTx("start", "2026-12-20T08:00:00.000Z", { occurred_at: "2026-12-20T08:00:00.000Z", balance_after_rwf: 200_000 });
const mistake = serverTx("bad", "2026-12-20T09:00:00.000Z", {
  occurred_at: "2026-12-20T09:00:00.000Z", amount_rwf: 50_000, principal_effect_rwf: -50_000, balance_after_rwf: null,
});

async function phone() {
  const { db } = await openTestDb();
  await applyServerPage(db, "transactions", [before], "x", { advanceCursor: true });
  setOfflineRuntime({ db, userId: "u", bootstrapped: true });
  const totals = async () => ({ balance: await getCurrentBalance(), list: (await getTransactions({})).map((r) => r.id) });
  return { db, totals };
}

beforeEach(() => {
  mockRpc.mockReset();
  mockRow.mockReset();
});
afterEach(() => setOfflineRuntime(null));

describe("voiding on the phone", () => {
  it("returns the offline copy's totals to their earlier values, and back when restored", async () => {
    const { db, totals } = await phone();
    const earlier = await totals();
    await applyServerPage(db, "transactions", [mistake], "x", { advanceCursor: true });
    const withMistake = await totals();
    expect(withMistake).not.toEqual(earlier);

    mockRpc.mockResolvedValue({ error: null });
    const changed = jest.fn();
    const stop = subscribeRuntime(changed);
    await voidTransaction("bad", "wrong_details");
    stop();
    expect(mockRpc).toHaveBeenCalledWith("void_transaction", { p_transaction_id: "bad", p_reason: "wrong_details" });
    expect(await totals()).toEqual(earlier);
    expect(changed).toHaveBeenCalled();

    // What the next sync brings for a void, then for a restore.
    const voidedRow = { ...mistake, status: "reversed", settlement_state: "reversed", principal_effect_rwf: 0, dedupe_state: "merged", updated_at: "2026-12-20T10:00:00.000Z" };
    await applyServerPage(db, "transactions", [voidedRow], "x", { advanceCursor: true });
    expect(await totals()).toEqual(earlier);
    await restoreTransaction("bad");
    await applyServerPage(db, "transactions", [{ ...mistake, updated_at: "2026-12-20T11:00:00.000Z" }], "x", { advanceCursor: true });
    expect(await totals()).toEqual(withMistake);
  });

  it("changes nothing on the phone when the server refuses", async () => {
    const { db, totals } = await phone();
    await applyServerPage(db, "transactions", [mistake], "x", { advanceCursor: true });
    const withMistake = await totals();
    mockRpc.mockResolvedValue({ error: { message: "linked_to_bill" } });
    await expect(voidTransaction("bad", "other")).rejects.toThrow(/pays a bill/);
    expect(await totals()).toEqual(withMistake);
  });

  it("never drops an entry that is still waiting to upload", async () => {
    const { db, totals } = await phone();
    await recordManualTransaction(db, { args: args({}), account: ACCOUNT, transactionId: "mine", opId: "op", nowIso: "x" });
    mockRpc.mockResolvedValue({ error: null });
    await voidTransaction("mine", "other");
    expect((await totals()).list).toContain("mine");
  });
});

describe("the void state", () => {
  it("offers nothing for a merged duplicate or when it can't be read", async () => {
    mockRow.mockResolvedValue({ data: { workspace_id: "w", dedupe_state: "merged", voided_at: null }, error: null });
    expect(await getVoidState("x")).toBeNull();
    mockRow.mockResolvedValue({ data: null, error: { message: "offline" } });
    expect(await getVoidState("x")).toBeNull();
  });

  it("says who voided it", async () => {
    mockRow.mockResolvedValue({
      data: { workspace_id: "w", dedupe_state: "merged", voided_at: "2026-12-20T10:00:00Z", voided_by: "me", void_reason: "other" }, error: null,
    });
    mockRpc.mockResolvedValue({ data: true, error: null });
    expect(await getVoidState("x")).toEqual({ canChange: true, voided: { at: "2026-12-20T10:00:00Z", by: "you", reason: "other" } });
  });
});

describe("the correction draft", () => {
  const row = {
    account_id: "a1", transaction_type: "transfer_out", direction: "out", currency: "RWF", amount_rwf: 50_000, fee_rwf: 250,
    occurred_at: "2026-12-20T22:30:00Z", counterparty_name: "Shop", notes: null,
  };
  it("keeps the details, with the date and time in Kigali", () => {
    expect(correctionDraft(row)).toEqual({
      accountId: "a1", transactionType: "send_money", direction: "out", amountText: "50000", feeText: "250",
      dateText: "2026-12-21", timeText: "00:30", counterpartyName: "Shop", notes: "",
    });
  });
  it("keeps cents exact and never picks a type the direction doesn't offer", () => {
    expect(correctionDraft({ ...row, currency: "EUR", amount_rwf: 1250 }).amountText).toBe("12.50");
    expect(correctionDraft({ ...row, direction: "in" })).toMatchObject({ transactionType: "other", feeText: "" });
  });
});
