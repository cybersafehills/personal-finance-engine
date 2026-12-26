import { selectWorkspace } from "@/features/spaces/selected-space";

import { cleanBankNumber, shortBankNumber } from "../bank-number-format";
import { loadOwnBanks, saveBankNumber } from "../bank-numbers";

const mockRpc = jest.fn();
const mockRows: Record<string, { data: unknown[] | null; error: unknown }> = {};
jest.mock("@/api/supabase", () => ({
  supabase: {
    rpc: (...args: unknown[]) => mockRpc(...args),
    from: (table: string) => {
      const query: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve(mockRows[table]).then(ok) };
      for (const step of ["select", "eq", "in", "is", "order"]) query[step] = () => query;
      return query;
    },
  },
}));

beforeEach(() => { mockRpc.mockReset().mockResolvedValue({ error: null }); selectWorkspace("space-a"); });

it("keeps zeroes and separators, and refuses what could change a dial code", () => {
  expect(cleanBankNumber(" 0012 3400-56 ")).toBe("00123400-56");
  for (const bad of ["*182*1#", "EQUITY", "12", ""]) expect(cleanBankNumber(bad)).toBeNull();
  expect(shortBankNumber("4002-111-222333")).toBe("•••• 2333");
});

it("saves, removes, and explains a refusal", async () => {
  expect(await saveBankNumber("a", " 4002111 ")).toEqual({ ok: true });
  expect(mockRpc).toHaveBeenLastCalledWith("set_wallet_account_number", { p_workspace_id: "space-a", p_account_id: "a", p_number: "4002111" });
  expect(await saveBankNumber("a", "")).toEqual({ ok: true });
  expect(await saveBankNumber("a", "#")).toMatchObject({ ok: false, message: expect.stringContaining("Check the account number") });
  expect(mockRpc).toHaveBeenCalledTimes(2);
  mockRpc.mockResolvedValue({ error: { message: "wallet_not_found" } });
  expect(await saveBankNumber("a", "4002111")).toMatchObject({ ok: false, message: expect.stringContaining("Only the person who added") });
});

it("lists the person's own bank accounts with their numbers, and none when they can't be read", async () => {
  mockRows.wallet_account_numbers = { data: [{ account_id: "a", account_number: "4002111" }], error: null };
  mockRows.accounts = { data: [{ id: "a", name: "Equity Bank" }], error: null };
  expect(await loadOwnBanks("space-a")).toEqual([{ accountId: "a", name: "Equity Bank", number: "4002111" }]);
  mockRows.wallet_account_numbers = { data: null, error: { message: "relation does not exist" } };
  expect(await loadOwnBanks("space-a")).toEqual([]);
});
