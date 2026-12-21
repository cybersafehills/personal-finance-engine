import { bearerPost } from "@/api/bearer";
import { requestService } from "../queries";
jest.mock("@/api/bearer", () => ({ bearerPost: jest.fn() }));
jest.mock("@/api/supabase", () => ({ supabase: null }));
jest.mock("@/features/pay/payment-accounts", () => ({ activeWorkspace: jest.fn() }));

beforeEach(() => (bearerPost as jest.Mock).mockReset());
it("does not submit an empty or sensitive control-character request", async () => {
  await expect(requestService("short")).rejects.toThrow();
  await expect(requestService("Water service\u0000request")).rejects.toThrow();
  expect(bearerPost).not.toHaveBeenCalled();
});
it.each([null, { ok: true }, { ok: false, submitted: true }])("does not report a submission from a malformed 200 response: %s", async body => {
  (bearerPost as jest.Mock).mockResolvedValue({ kind: "response", status: 200, body });
  await expect(requestService("Please add a water service")).rejects.toThrow();
});
it("acknowledges only the shared moderation endpoint's explicit success", async () => {
  (bearerPost as jest.Mock).mockResolvedValue({ kind: "response", status: 200, body: { ok: true, submitted: true } });
  await expect(requestService("Please add a water service")).resolves.toBeUndefined();
  expect(bearerPost).toHaveBeenCalledWith("/api/mobile/directory-suggestions", { body: "Please add a water service" });
});
