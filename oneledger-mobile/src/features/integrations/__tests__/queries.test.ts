import { loadIntegrations } from "../queries";
const mockFlags = jest.fn(), mockAccounts = jest.fn();
jest.mock("@/api/mobile-api", () => ({ fetchMoreFlags: () => mockFlags() }));
jest.mock("@/features/accounts/queries", () => ({ loadAccounts: (space: string) => mockAccounts(space) }));
beforeEach(() => { jest.clearAllMocks();mockFlags.mockResolvedValue({integrations:true}); });
it("reads only the requested Space and omits archived accounts", async () => {
  mockAccounts.mockResolvedValue([{id:"a",archived:false},{id:"b",archived:true}]);
  expect((await loadIntegrations("s1")).accounts).toEqual([{id:"a",archived:false}]);
  expect(mockAccounts).toHaveBeenCalledWith("s1");
});
it("does not read account data when the feature is disabled", async () => {
  mockFlags.mockResolvedValue({integrations:false});
  expect((await loadIntegrations("s1")).enabled).toBe(false);
  expect(mockAccounts).not.toHaveBeenCalled();
});
it("fails closed when feature availability cannot be checked", async () => {
  mockFlags.mockResolvedValue(null);
  await expect(loadIntegrations("s1")).rejects.toThrow("Couldn’t check integrations");
  expect(mockAccounts).not.toHaveBeenCalled();
});
it("distinguishes a failed account read from an empty account list", async () => {
  mockAccounts.mockRejectedValue(new Error("unavailable"));
  expect((await loadIntegrations("s1")).accounts).toBeNull();
});
