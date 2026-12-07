import { parseSummary, applyReferral, loadReferrals } from "../actions";
import { bearerGet, bearerPost } from "@/api/bearer";
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://oneledger.test" } }));
jest.mock("@/api/bearer", () => ({ bearerGet: jest.fn(), bearerPost: jest.fn(), failureForOutcome: () => ({ message: "Unavailable" }) }));
const code = "a".repeat(32);
it("accepts only canonical invitation URLs and explicit availability", () => {
  expect(parseSummary({ available: true, url: `https://oneledger.test/join/${code}` })).toMatchObject({ available: true, url: `https://oneledger.test/join/${code}` });
  for (const url of [`https://evil.test/join/${code}`, `https://oneledger.test/join/${code}?next=evil`, `http://oneledger.test/join/${code}`, `https://user@oneledger.test/join/${code}`]) expect(parseSummary({ url }).url).toBeNull();
  expect(parseSummary({ available: "yes", history: [{ status: "qualified", count: -1 }, { status: "paid", count: 3 }] })).toMatchObject({ available: false, history: [] });
});
it("does not send malformed claims", async () => {
  (bearerPost as jest.Mock).mockClear();
  expect(await applyReferral("../bad")).toBe(false);
  expect(bearerPost).not.toHaveBeenCalled();
});
it("does not treat a rejected server claim as recorded", async () => {
  (bearerPost as jest.Mock).mockResolvedValue({ kind: "response", status: 422, body: { ok: false } });
  expect(await applyReferral(code)).toBe(false);
});
it("fails safely when the feature is unavailable", async () => {
  (bearerGet as jest.Mock).mockResolvedValue({ kind: "response", status: 404, body: { ok: false } });
  await expect(loadReferrals()).rejects.toThrow("unavailable");
});
