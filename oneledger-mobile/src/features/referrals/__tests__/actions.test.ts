import { applyReferral, loadReferrals, shareUrl } from "../actions";
import { inviteHint } from "../InviteRow";
import { bearerGet, bearerPost } from "@/api/bearer";
import { parseReferralSummary } from "../../../../../web/shared/referrals";
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://api.oneledger.me" } }));
jest.mock("@/api/bearer", () => ({ bearerGet: jest.fn(), bearerPost: jest.fn(), failureForOutcome: () => ({ message: "Unavailable" }) }));
jest.mock("@/features/settings/MenuUI", () => ({ MenuRow: () => null }));
jest.mock("@/hooks/useQuery", () => ({ useQuery: () => ({ data: null }) }));
const post = bearerPost as jest.Mock, get = bearerGet as jest.Mock;
beforeEach(() => { post.mockReset(); get.mockReset(); });

it("shares links on any of OneLedger's own addresses, whichever one the API uses", () => {
  for (const host of ["oneledger.me", "www.oneledger.me", "app.oneledger.me", "api.oneledger.me"]) expect(shareUrl(`https://${host}/join/K7MP2QXR`)).toBe(`https://${host}/join/K7MP2QXR`);
  expect(shareUrl(`https://oneledger.me/join/${"a".repeat(32)}`)).not.toBeNull();
  for (const url of [null, "", "https://evil.test/join/K7MP2QXR", "https://oneledger.me.evil.test/join/K7MP2QXR", "https://oneledger.me/join/K7MP2QXR?next=evil", "http://oneledger.me/join/K7MP2QXR", "https://user@oneledger.me/join/K7MP2QXR", "https://oneledger.me/join/K7MP2QX0", "https://oneledger.me/pay/K7MP2QXR"]) expect(shareUrl(url)).toBeNull();
});
it("sends a tidy code however it was typed, and never a malformed one", async () => {
  post.mockResolvedValue({ kind: "response", status: 200, body: { recorded: true } });
  for (const typed of [" k7mp 2qxr", "https://oneledger.me/join/K7MP2QXR"]) expect(await applyReferral(typed)).toBe("recorded");
  expect(post.mock.calls.map((c) => c[1])).toEqual([{ code: "K7MP2QXR" }, { code: "K7MP2QXR" }]);
  expect(await applyReferral("../bad")).toBe("unrecognised");
  expect(post).toHaveBeenCalledTimes(2);
});
it("tells a refused code from a failed connection", async () => {
  post.mockResolvedValueOnce({ kind: "response", status: 422, body: { ok: false } });
  expect(await applyReferral("K7MP2QXR")).toBe("refused");
  post.mockResolvedValueOnce({ kind: "response", status: 503, body: {} });
  expect(await applyReferral("K7MP2QXR")).toBe("offline");
  post.mockResolvedValueOnce({ kind: "network" });
  expect(await applyReferral("K7MP2QXR")).toBe("offline");
});
it("fails safely when the feature is unavailable", async () => {
  get.mockResolvedValue({ kind: "response", status: 404, body: { ok: false } });
  await expect(loadReferrals()).rejects.toThrow("unavailable");
});
it("says in More what is worth opening the page for", () => {
  const offer = { plan: "household", referrer_days: 30, friend_days: 14 };
  const hint = (raw: Record<string, unknown>) => inviteHint(parseReferralSummary(raw, null), "Share OneLedger");
  expect(inviteHint(null, "Share OneLedger")).toBe("Share OneLedger");
  expect(hint({ available: false })).toBe("Share OneLedger");
  expect(hint({ offer })).toBe("Get 30 free days while your friend gets 14 free days");
  expect(hint({ offer, can_apply: true })).toMatch(/Add their code/);
  expect(hint({ offer, invitation: { status: "attributed", rewards: true } })).toMatch(/free days are waiting/);
});
