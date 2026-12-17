import { hasAccount, loadSetupState } from "../service";
import { getDeviceStatus, listPairableAccounts } from "@/features/pairing/pairing";

const mockSingle = jest.fn();
const mockRead = jest.fn();
const mockQuery = {
  select: jest.fn().mockReturnThis(), eq: jest.fn().mockReturnThis(), is: jest.fn().mockReturnThis(), order: jest.fn().mockReturnThis(), retry: jest.fn().mockReturnThis(),
  maybeSingle: () => mockSingle(),
  then: (resolve: (value: unknown) => unknown, reject: (error: unknown) => unknown) => mockRead().then(resolve, reject),
};
jest.mock("@/api/supabase", () => ({ supabase: { from: () => mockQuery } }));
jest.mock("@/features/pay/payment-accounts", () => ({ activeWorkspace: async () => ({ workspaceId: "personal-space" }) }));
jest.mock("@/features/capture/capture", () => ({ captureIsDemo: false }));

beforeEach(() => {
  mockSingle.mockReset(); mockRead.mockReset();
  mockQuery.eq.mockClear(); mockQuery.is.mockClear();
});

it("restores saved setup progress and intent from the user's profile", async () => {
  mockSingle.mockResolvedValue({ data: { onboarding_step: "setup", onboarding_intent: "business", first_name: "Cielo", country_code: "RW" }, error: null });
  expect(await loadSetupState("user-1")).toMatchObject({ step: "setup", intent: "business", firstName: "Cielo" });
  expect(mockQuery.eq).toHaveBeenCalledWith("id", "user-1");
});

it("checks and lists only active supported tracking accounts, and preserves unknown on read failure", async () => {
  mockRead.mockResolvedValue({ count: 1, data: [], error: null });
  expect(await hasAccount()).toBe(true);
  expect(mockQuery.eq).toHaveBeenCalledWith("workspace_id", "personal-space");
  expect(mockQuery.eq).toHaveBeenCalledWith("provider", "mtn_momo");
  expect(mockQuery.eq).toHaveBeenCalledWith("currency", "RWF");
  expect(mockQuery.is).toHaveBeenCalledWith("archived_at", null);
  await listPairableAccounts();
  mockRead.mockResolvedValue({ count: null, error: new Error("network failure") });
  expect(await hasAccount()).toBeNull();
});

it("distinguishes a missing device from a failed device read", async () => {
  mockSingle.mockResolvedValueOnce({ data: null, error: null });
  expect(await getDeviceStatus("device-1")).toBeNull();
  mockSingle.mockResolvedValueOnce({ data: null, error: new Error("database unavailable") });
  await expect(getDeviceStatus("device-1")).rejects.toThrow("Could not check this phone's connection");
});
