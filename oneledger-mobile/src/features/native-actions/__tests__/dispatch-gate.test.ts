import {
  canDispatchAction,
  clearNativeActions,
  nativeActionPath,
  pendingNativeAction,
  receiveNativeAction,
  takePendingNativeAction,
} from "../routes";

const NOW = new Date("2026-12-13T10:00:00Z");
const inOneHour = Math.floor(NOW.getTime() / 1000) + 3600;
const open = {
  foreground: true,
  ready: true,
  expiresAt: inOneHour,
  mfaRequired: false,
  setupPending: false,
  locked: false,
  obscured: false,
  hasScope: true,
};

beforeEach(() => {
  jest.useFakeTimers().setSystemTime(NOW);
  clearNativeActions();
});
afterEach(() => jest.useRealTimers());

describe("canDispatchAction: a shortcut only navigates when every guard is open", () => {
  it("allows a foreground, ready, authenticated, unlocked session with a Space", () => {
    expect(canDispatchAction(open)).toBe(true);
  });

  it.each([
    ["in the background", { foreground: false }],
    ["before startup finishes", { ready: false }],
    ["while MFA is outstanding", { mfaRequired: true }],
    ["during account setup", { setupPending: true }],
    ["while the app lock is shown", { locked: true }],
    ["while the screen is obscured", { obscured: true }],
    ["with no active Space", { hasScope: false }],
    ["with no session expiry", { expiresAt: undefined }],
    ["with a non-finite expiry", { expiresAt: Number.NaN }],
    ["after the session expired", { expiresAt: Math.floor(NOW.getTime() / 1000) - 1 }],
  ])("refuses %s", (_name, override) => {
    expect(canDispatchAction({ ...open, ...override })).toBe(false);
  });
});

describe("pending action lifetime", () => {
  it("is consumed once", () => {
    receiveNativeAction("oneledger://actions/scan");
    expect(takePendingNativeAction()).toBe("/scan");
    expect(takePendingNativeAction()).toBeNull();
  });

  it("is refused after 120 seconds, for example after a long sign-in", () => {
    receiveNativeAction("oneledger://actions/send-money");
    jest.setSystemTime(NOW.getTime() + 121_000);
    expect(takePendingNativeAction()).toBeNull();
    expect(pendingNativeAction()).toBeNull();
  });

  it("is still honoured just inside the window", () => {
    receiveNativeAction("oneledger://actions/send-money");
    jest.setSystemTime(NOW.getTime() + 119_000);
    expect(takePendingNativeAction()).toBe("/pay-new");
  });

  it("is refused if the device clock moves backwards", () => {
    receiveNativeAction("oneledger://actions/send-money");
    jest.setSystemTime(NOW.getTime() - 5_000);
    expect(takePendingNativeAction()).toBeNull();
  });

  it("is discarded on sign-out or when the Space changes", () => {
    receiveNativeAction("oneledger://actions/send-money");
    clearNativeActions();
    expect(takePendingNativeAction()).toBeNull();
  });

  it("is cleared by a bare launch or an unknown link instead of staying pending", () => {
    receiveNativeAction("oneledger://actions/send-money");
    receiveNativeAction("oneledger://actions/not-a-real-action");
    expect(pendingNativeAction()).toBeNull();
  });

  it("the latest distinct action wins", () => {
    receiveNativeAction("oneledger://actions/scan");
    receiveNativeAction("oneledger://actions/services");
    expect(takePendingNativeAction()).toBe("/ussd");
  });
});

describe("repeat suppression", () => {
  it("ignores the same action twice within 1.2 seconds", () => {
    receiveNativeAction("oneledger://actions/scan");
    expect(takePendingNativeAction()).toBe("/scan");
    jest.setSystemTime(NOW.getTime() + 500);
    receiveNativeAction("oneledger://actions/scan");
    expect(pendingNativeAction()).toBeNull();
  });

  it("accepts it again once 1.2 seconds have passed", () => {
    receiveNativeAction("oneledger://actions/scan");
    takePendingNativeAction();
    jest.setSystemTime(NOW.getTime() + 1_200);
    receiveNativeAction("oneledger://actions/scan");
    expect(takePendingNativeAction()).toBe("/scan");
  });

  it("does not suppress a different action", () => {
    receiveNativeAction("oneledger://actions/scan");
    takePendingNativeAction();
    jest.setSystemTime(NOW.getTime() + 100);
    receiveNativeAction("oneledger://actions/wallets");
    expect(takePendingNativeAction()).toBe("/wallets");
  });

  it("does not keep a pairing code in the repeat record", () => {
    const code = `olp_${"a".repeat(20)}`;
    receiveNativeAction(`oneledger://pair?c=${code}`);
    takePendingNativeAction();
    clearNativeActions();
    receiveNativeAction(`oneledger://pair?c=${code}`);
    expect(takePendingNativeAction()).toBe(`/pair?c=${code}`);
  });
});

describe("link parsing never lets a shortcut choose a destination or an amount", () => {
  it.each([
    "oneledger://actions/send-money?amount=5000&to=0788000000",
    "oneledger://actions/../pay-new",
    "oneledger://actions/%2e%2e/pay-new",
    "oneledger://actions/pay%2fnew",
    "https://example.test/actions/send-money",
    "oneledger://user:pw@actions/scan",
    "oneledger://actions:8080/scan",
    "oneledger://actions/scan#frag",
    "oneledger://actions/__proto__",
    "oneledger://actions/constructor",
    "oneledger://actions/scan\n",
    "javascript:alert(1)",
    `oneledger://actions/${"a".repeat(3000)}`,
  ])("rejects %s", (raw) => {
    expect(nativeActionPath(raw)).toBe("/");
  });

  it("drops any payment parameter on a screen link", () => {
    expect(nativeActionPath("/pay-new?amount=9000&to=0788000000")).toBe("/pay-new");
  });
});
