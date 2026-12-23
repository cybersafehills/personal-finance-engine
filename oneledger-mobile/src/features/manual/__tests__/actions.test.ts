import { createManualTransaction } from "../actions";
import type { ManualTransactionArgs } from "../input";

const mockRpc = jest.fn();
jest.mock("@/api/supabase", () => ({ supabase: { rpc: (...a: unknown[]) => mockRpc(...a) } }));

const args: ManualTransactionArgs = {
  p_account_id: "a", p_transaction_type: "merchant_payment", p_direction: "out", p_amount_minor: 4200,
  p_fee_minor: 0, p_occurred_at: "2026-11-17T08:00:00.000Z", p_counterparty_name: null, p_notes: null,
};
const ids = { opId: "op-1", transactionId: "tx-1" };

it("OL-IOS-030: sends the entry's own ids, so the server can recognise a retry", async () => {
  mockRpc.mockResolvedValue({ data: { status: "replayed", id: "tx-1" }, error: null });
  expect(await createManualTransaction(args, ids)).toBe("tx-1");
  expect(mockRpc).toHaveBeenCalledWith("sync_create_manual_transaction", { ...args, p_op_id: "op-1", p_id: "tx-1" });
});

it("says so when the server refuses", async () => {
  mockRpc.mockResolvedValue({ data: null, error: { message: "not_found_or_forbidden" } });
  await expect(createManualTransaction(args, ids)).rejects.toThrow();
});
