import { addUtilityId, loadUtilityCodes, loadUtilityIds, setUsualAmount } from "../api";

const mockCalls: unknown[][] = [];
let mockAnswer: { data: unknown; error: { code?: string } | null };
const mockRpc = jest.fn();
jest.mock("@/features/pay/payment-accounts", () => ({ activeWorkspace: () => Promise.resolve({ workspaceId: "w1", personal: true, userId: "u1" }) }));
jest.mock("@/api/supabase", () => {
  const chain: unknown = new Proxy({}, {
    get: (_t, method: string) => method === "then"
      ? (done: (v: unknown) => void) => done(mockAnswer)
      : (...args: unknown[]) => { mockCalls.push([method, ...args]); return chain; },
  });
  return { supabase: { from: (table: string) => { mockCalls.push(["from", table]); return chain; }, rpc: (...a: unknown[]) => mockRpc(...a) } };
});

beforeEach(() => {
  mockCalls.length = 0;
  mockAnswer = { data: [], error: null };
  mockRpc.mockReset().mockResolvedValue({ data: "m1", error: null });
});

it("reads a meter saved before beside the other numbers, in the active Space", async () => {
  mockAnswer.data = [
    { id: "m1", display_name: "House", kind: "meter", account_reference: "04111111111", bill_service: null, bill_provider: null, usual_amount: 5000, is_default: true },
    { id: "x", display_name: "Old biller", kind: "biller", account_reference: "77", bill_service: null, bill_provider: null, usual_amount: null, is_default: false },
  ];
  expect(await loadUtilityIds()).toEqual([{ id: "m1", name: "House", number: "04111111111", usualAmount: 5000, isMain: true, service: "buy_electricity", provider: "reg" }]);
  expect(mockCalls).toContainEqual(["eq", "workspace_id", "w1"]);
});

it("saves a meter with the function that already keeps meters, so it is never stored twice", async () => {
  expect(await addUtilityId({ service: "buy_electricity", provider: "reg" }, "04111111111", "House")).toEqual({ ok: true, id: "m1" });
  expect(mockRpc).toHaveBeenCalledWith("save_meter", { p_workspace: "w1", p_meter: "04111111111", p_name: "House", p_make_default: false });
  expect(mockCalls).toEqual([]);
});

it("saves another number with its service and company, and names a duplicate", async () => {
  mockAnswer.data = { id: "b1" };
  expect(await addUtilityId({ service: "pay_water", provider: "wasac" }, "1234567", "Home")).toEqual({ ok: true, id: "b1" });
  expect(mockCalls).toContainEqual(["insert", expect.objectContaining({ workspace_id: "w1", kind: "biller", account_reference: "1234567", bill_service: "pay_water", bill_provider: "wasac" })]);
  mockAnswer = { data: null, error: { code: "23505" } };
  expect(await addUtilityId({ service: "pay_water", provider: "wasac" }, "1234567", "Home")).toEqual({ ok: false, reason: "duplicate" });
});

it("doesn't call a change that touched nothing a success", async () => {
  expect(await setUsualAmount("b1", 5000)).toEqual({ ok: false, reason: "failed" });
  mockAnswer.data = [{ id: "b1" }];
  expect(await setUsualAmount("b1", 5000)).toEqual({ ok: true, id: "b1" });
});

it("fails loudly when the codes can't be read, so it never looks like there are none", async () => {
  mockAnswer = { data: null, error: { code: "x" } };
  await expect(loadUtilityCodes()).rejects.toThrow();
});
