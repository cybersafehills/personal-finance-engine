import { isExpoPushToken, pushTarget } from "../push-routing";

describe("pushTarget", () => {
  const id = "11111111-2222-3333-4444-555555555555";

  it("opens the transaction for a transaction notification", () => {
    expect(pushTarget({ resourceType: "transaction", resourceId: id })).toEqual({
      pathname: "/transaction/[id]",
      params: { id },
    });
  });

  it("opens Recurring payments for a due reminder", () => {
    expect(pushTarget({ resourceType: "recurring_payment", resourceId: "11111111-1111-4111-8111-111111111111" })).toEqual({ pathname: "/recurring" });
  });

  it("opens a daily report itself, and Reports for a summary", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(pushTarget({ resourceType: "report", resourceId: id })).toEqual({ pathname: "/report/[id]", params: { id } });
    expect(pushTarget({ resourceType: "report", resourceId: null })).toEqual({ pathname: "/reports" });
    expect(pushTarget({ resourceType: "report", resourceId: "../admin" })).toEqual({ pathname: "/reports" });
  });

  it("opens the forecast for an insight update, which carries no id", () => {
    expect(pushTarget({ resourceType: "forecast", resourceId: null })).toEqual({ pathname: "/forecast" });
    expect(pushTarget({ resourceType: "forecast" })).toEqual({ pathname: "/forecast" });
  });

  it("opens the notifications list for everything else", () => {
    expect(pushTarget({ resourceType: "budget", resourceId: id })).toEqual({ pathname: "/notifications" });
    expect(pushTarget({ eventKey: "member.joined" })).toEqual({ pathname: "/notifications" });
    expect(pushTarget(null)).toEqual({ pathname: "/notifications" });
    expect(pushTarget("transaction")).toEqual({ pathname: "/notifications" });
  });

  it("never builds a route from a malformed id", () => {
    for (const bad of ["../settings", "", 42, "not-a-uuid", `${id}/x`]) {
      expect(pushTarget({ resourceType: "transaction", resourceId: bad })).toEqual({
        pathname: "/notifications",
      });
    }
  });
});

describe("isExpoPushToken", () => {
  it("matches the server's token rule", () => {
    expect(isExpoPushToken("ExponentPushToken[abc_DEF-123]")).toBe(true);
    expect(isExpoPushToken("ExpoPushToken[abc]")).toBe(true);
    expect(isExpoPushToken("ExponentPushToken[]")).toBe(false);
    expect(isExpoPushToken("fcm:abc")).toBe(false);
    expect(isExpoPushToken(undefined)).toBe(false);
  });
});

it("routes request and referral notifications only to protected workflows", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  expect(pushTarget({ resourceType: "payment_request", resourceId: id })).toEqual({ pathname: "/request/[id]", params: { id } });
  expect(pushTarget({ resourceType: "payment_request", resourceId: "../../admin" })).toEqual({ pathname: "/notifications" });
  expect(pushTarget({ resourceType: "referral", resourceId: "https://evil.test" })).toEqual({ pathname: "/referrals" });
});
