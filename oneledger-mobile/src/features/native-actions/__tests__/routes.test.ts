import { explicitNavigationReceived, nativeActionPath, NATIVE_ACTIONS, receiveNativeAction, takePendingNativeAction } from "../routes";

it("routes every advertised action to a protected application workflow", () => {
  for (const [action, target] of Object.entries(NATIVE_ACTIONS)) {
    expect(nativeActionPath(`oneledger://actions/${action}`)).toBe(target);
    expect(nativeActionPath(`/actions/${action}`)).toBe(target);
  }
});
it.each([
  "https://evil.test/actions/pay", "javascript:alert(1)", "//evil.test/pay",
  "oneledger://user:pass@actions/pay", "oneledger://actions/pay?amount=100",
  "oneledger://actions/pay#confirmed", "oneledger://actions/unknown",
  "oneledger://actions/%70ay", "oneledger://actions/pay\\bad", "garbage",
])("rejects malicious or unsupported action %s", (raw) => expect(nativeActionPath(raw)).toBe("/"));
it("removes payment parameters from legacy screen links", () => {
  expect(nativeActionPath("oneledger://pay-new?amount=100&recipient=250788123456")).toBe("/pay-new");
});
it("preserves validated resource IDs, with no injected destination", () => {
  const path = "/request/11111111-1111-1111-1111-111111111111";
  expect(nativeActionPath(`oneledger://${path}?destination=evil`)).toBe(path);
  expect(nativeActionPath("oneledger://request/not-an-id")).toBe("/");
});
it("an invitation link carries only a tidy code", () => {
  expect(nativeActionPath("oneledger://referrals?code=k7mp2qxr&next=https://evil.test")).toBe("/referrals?code=K7MP2QXR");
  expect(nativeActionPath("oneledger://referrals?code=../pay")).toBe("/referrals");
  expect(nativeActionPath("oneledger://referrals")).toBe("/referrals");
});
it("retains only valid legacy pairing links", () => {
  const code = "olp_abcdefghijklmnopqrst";
  expect(nativeActionPath(`oneledger://pair?c=${code}`)).toBe(`/pair?c=${code}`);
  expect(nativeActionPath(`oneledger://pair?c=${code}&next=https://evil.test`)).toBe("/");
});
it("keeps a validated action through authentication, and consumes it only once", () => {
  expect(receiveNativeAction("oneledger://actions/request-money")).toBe("/request-new");
  expect(takePendingNativeAction()).toBe("/request-new");
  expect(takePendingNativeAction()).toBeNull();
  receiveNativeAction("https://evil.test/pay");
  expect(takePendingNativeAction()).toBeNull();
});
it("App Experience: dashboard and Express shortcuts are explicit and outrank the saved experience", () => {
  const routes = { nativeActionPath, receiveNativeAction, takePendingNativeAction, explicitNavigationReceived };
  expect(routes.nativeActionPath("oneledger://actions/dashboard")).toBe("/?open=home");
  expect(routes.nativeActionPath("oneledger://actions/express")).toBe("/pay");
  expect(routes.nativeActionPath("oneledger://pay")).toBe("/pay");
  // The Left to spend widget opens these.
  expect(routes.nativeActionPath("oneledger://left-to-spend")).toBe("/left-to-spend");
  expect(routes.nativeActionPath("oneledger://actions/budgets")).toBe("/budgets");
  routes.receiveNativeAction("oneledger://actions/dashboard");
  expect(routes.takePendingNativeAction()).toBe("/?open=home");
  // Still known after the target was opened, so the launch never jumps away from it.
  expect(routes.explicitNavigationReceived()).toBe(true);
});
