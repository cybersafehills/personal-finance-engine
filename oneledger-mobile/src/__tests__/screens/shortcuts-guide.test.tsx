import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Alert, AppState, Linking, Platform, StyleSheet } from "react-native";

import AutomaticTracking from "@/app/(app)/shortcuts";
import { TrackingExit } from "@/features/tracking/exit";
import { redirectSystemPath } from "@/app/+native-intent";
import { resetRouterMock, router } from "@/test/router-mock";

const mockListAccounts = jest.fn();
const mockStartPairing = jest.fn();
const mockPairingStatus = jest.fn();
const mockDeviceStatus = jest.fn();
const mockDeliveryStatus = jest.fn();
const mockDisconnect = jest.fn();
const mockLoadId = jest.fn();
const mockSaveId = jest.fn();
const mockClearId = jest.fn();
const mockLoadDone = jest.fn();
const mockSaveDone = jest.fn();
const mockAgreed = { current: true };
const mockPending = { current: null as null | { sessionId: string; expiresAtIso: string } };
let iosVersion: jest.SpyInstance;
const mockSettings = { url: "https://www.icloud.com/shortcuts/combined", bundled: false, v33: false };

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("expo-linking", () => ({ createURL: (path: string) => `oneledger://${path}` }));
jest.mock("@/lib/config", () => ({
  config: {
    apiBaseUrl: "https://web.test",
    get combinedShortcutUrl() { return mockSettings.url; },
    get shortcutHasAutomation() { return mockSettings.bundled; },
    get shortcutAsksAndSendsSender() { return mockSettings.v33; },
  },
}));
jest.mock("@/features/pairing/pairing", () => ({
  listPairableAccounts: () => mockListAccounts(),
  startPairingSession: (account: unknown) => mockStartPairing(account),
  getPairingSessionStatus: (id: string) => mockPairingStatus(id),
  disconnectIphone: (id: string) => mockDisconnect(id),
  getDeviceStatus: (id: string) => mockDeviceStatus(id),
  getShortcutDeliveryStatus: (id: string) => mockDeliveryStatus(id),
}));
jest.mock("@/features/ios-shortcuts/store", () => ({
  loadIosDeviceCredentialId: () => mockLoadId(),
  saveIosDeviceCredentialId: (id: string) => mockSaveId(id),
  clearIosDeviceCredentialId: () => mockClearId(),
  loadIosSetupDone: () => mockLoadDone(),
  saveIosSetupDone: (id: string) => mockSaveDone(id),
  loadPendingCheck: async () => mockPending.current,
  savePendingCheck: async (check: typeof mockPending.current) => { mockPending.current = check; },
  clearPendingCheck: async () => { mockPending.current = null; },
  loadTrackingAgreed: async () => mockAgreed.current,
  saveTrackingAgreed: async () => { mockAgreed.current = true; },
  clearTrackingAgreed: async () => { mockAgreed.current = false; },
}));

const account = { id: "a1", name: "MTN MoMo", provider: "mtn_momo", workspaceId: "w1" };
const active = { status: "active", createdAtIso: new Date().toISOString(), lastUsedAtIso: null };
const evidence = (over: Record<string, unknown> = {}) => ({ testAt: null, captureAt: null, rejection: null, ...over });
const back = "&x-success=oneledger%3A%2F%2Fshortcuts%2Fdone&x-cancel=oneledger%3A%2F%2Fshortcuts%2Fcancelled&x-error=oneledger%3A%2F%2Fshortcuts%2Ffailed";
const runUrl = (input: string) =>
  `shortcuts://x-callback-url/run-shortcut?name=OneLedger%20Capture&input=text&text=${input}${back}`;

beforeEach(() => {
  jest.useFakeTimers();
  resetRouterMock();
  [mockListAccounts, mockStartPairing, mockPairingStatus, mockDeviceStatus, mockDeliveryStatus, mockDisconnect, mockLoadId, mockSaveId, mockClearId, mockLoadDone, mockSaveDone].forEach((m) => m.mockReset());
  mockSettings.url = "https://www.icloud.com/shortcuts/combined";
  mockSettings.bundled = false;
  mockSettings.v33 = false;
  mockPending.current = null;
  mockAgreed.current = true;
  mockSaveId.mockResolvedValue(undefined);
  iosVersion = jest.spyOn(Platform, "Version", "get");
  iosVersion.mockReturnValue("27.0");
  mockListAccounts.mockResolvedValue({ ok: true, accounts: [account] });
  mockStartPairing.mockResolvedValue({
    ok: true, token: "olp_TESTTOKEN123", sessionId: "s1",
    expiresAtIso: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  mockPairingStatus.mockResolvedValue({ status: "pending", deviceCredentialId: null });
  mockDeviceStatus.mockResolvedValue(active);
  mockDeliveryStatus.mockResolvedValue(evidence());
  mockLoadId.mockResolvedValue(null);
  mockLoadDone.mockResolvedValue(null);
  jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const press = async (label: string) => fireEvent.press(await screen.findByRole("button", { name: label }));
async function tick(ms: number) {
  await act(async () => { jest.advanceTimersByTime(ms); });
}
async function toCheck() {
  await render(<AutomaticTracking />);
  if (mockSettings.bundled) {
    await press("Add the shortcut");
    await press("I’ve added the shortcut");
  } else await press("I already have it");
  await screen.findByText("Check your shortcut");
}
async function toTurnOn() {
  await toCheck();
  await press("Verify shortcut");
  mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
  mockDeliveryStatus.mockResolvedValue(evidence({ testAt: new Date().toISOString() }));
  await tick(3_100);
  await tick(3_100);
  await screen.findByText("Turn on automatic tracking");
}

/** The picture is hidden from screen readers, so it is looked up as hidden. */
const inPicture = (id: string) => screen.queryAllByTestId(id, { includeHiddenElements: true }).length;

describe("before setup: what is sent to OneLedger", () => {
  beforeEach(() => { mockAgreed.current = false; });

  it("says the text is sent, links to the policy, and starts nothing until the person agrees", async () => {
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/sends its text to OneLedger, to read the amount, who it was with and the date/)).toBeTruthy();
    expect(screen.getByText(/We don’t keep the others/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add the shortcut" })).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: "Privacy Policy" }));
    expect(router.push).toHaveBeenCalledWith("/privacy-policy");
    await press("I agree, continue");
    expect(await screen.findByRole("button", { name: "Add the shortcut" })).toBeTruthy();
    expect(mockAgreed.current).toBe(true);
  });

  it("can be left with Not now, wherever setup was opened from", async () => {
    const exit = jest.fn();
    await render(<TrackingExit.Provider value={exit}><AutomaticTracking /></TrackingExit.Provider>);
    await press("Not now");
    expect(exit).toHaveBeenCalled();
    expect(mockAgreed.current).toBe(false);
    expect(Linking.openURL).not.toHaveBeenCalled();
  });

  it("is asked before a half-finished setup goes on", async () => {
    mockLoadId.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Before you start")).toBeTruthy();
    expect(screen.queryByText("Check your shortcut")).toBeNull();
    await press("I agree, continue");
    expect(await screen.findByText("Check your shortcut")).toBeTruthy();
  });

  it("does not interrupt tracking that is already set up", async () => {
    mockLoadId.mockResolvedValue("cred-9");
    mockLoadDone.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    expect(await screen.findByText("You’re all set")).toBeTruthy();
  });

  it("leads to adding the wallet when a bank message has nowhere to go", async () => {
    mockLoadId.mockResolvedValue("cred-9");
    mockLoadDone.mockResolvedValue("cred-9");
    mockDeliveryStatus.mockResolvedValue(evidence({ rejection: { created_at: new Date().toISOString(), reason_code: "NO_MATCHING_WALLET" } }));
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/isn't in this Space yet/)).toBeTruthy();
    await press("Add the wallet");
    expect(router.push).toHaveBeenCalledWith("/accounts");
  });
});

describe("once Shortcut 3.3.0 is the published link", () => {
  beforeEach(() => { mockSettings.bundled = true; mockSettings.v33 = true; });

  it("says who the message came from is sent too, and not kept", async () => {
    mockAgreed.current = false;
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/its text and who it came from \(a name or number\)/)).toBeTruthy();
    expect(screen.getByText(/We don’t keep the sender’s name or number, or the other messages/)).toBeTruthy();
  });

  it("acts out turning the switch on while adding, page by page", async () => {
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Set Up Shortcut")).toBeTruthy();
    expect(screen.getByText(/Delete any older OneLedger Capture/)).toBeTruthy();
    await tick(3_900);
    expect(screen.getByText("Step 2 of 4", { includeHiddenElements: true })).toBeTruthy();
    expect(inPicture("switch-off")).toBe(1);
    await tick(3_900);
    expect(inPicture("switch-on")).toBe(1);
    expect(screen.getByText("Add Shortcut")).toBeTruthy();
    await tick(3_900);
    expect(screen.getByText("All Shortcuts", { includeHiddenElements: true })).toBeTruthy();
    await press("Add the shortcut");
    expect(Linking.openURL).toHaveBeenLastCalledWith(mockSettings.url);
  });

  it("never tells someone whose switch is already green to tap it", async () => {
    await toTurnOn();
    expect(screen.getByText("Green")).toBeTruthy();
    expect(screen.getByText(/Leave it, and come back here/)).toBeTruthy();
    expect(inPicture("switch-on")).toBe(1);
    expect(inPicture("finger")).toBe(0);
    expect(screen.queryByText("grey switch")).toBeNull();
    // Skipped or missed while adding: still caught here, before "all set".
    expect(screen.queryByText("It’s already on")).toBeNull();
    await press("Next step");
    expect(screen.getByText("Grey")).toBeTruthy();
    expect(inPicture("switch-off")).toBe(1);
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://automations");
    await press("It’s green");
    expect(await screen.findByText("You’re all set")).toBeTruthy();
  });

  it("changes nothing in the steps on iOS 26, where Apple drops the automation", async () => {
    iosVersion.mockReturnValue("26.5");
    await render(<AutomaticTracking />);
    expect(await screen.findByRole("button", { name: "Add the shortcut" })).toBeTruthy();
    expect(screen.queryByText("Set Up Shortcut")).toBeNull();
    expect(screen.getByText("Add Shortcut")).toBeTruthy();
    await screen.unmount();
    await toTurnOn();
    expect(screen.getAllByText("New Automation", { includeHiddenElements: true })).toHaveLength(2);
    expect(screen.queryByText("It’s green")).toBeNull();
  });
});

describe("step 1: add the shortcut", () => {
  it("opens the one shortcut, then asks for confirmation", async () => {
    await render(<AutomaticTracking />);
    await press("Add the shortcut");
    expect(Linking.openURL).toHaveBeenLastCalledWith(mockSettings.url);
    await press("I’ve added the shortcut");
    expect(await screen.findByText("Check your shortcut")).toBeTruthy();
    expect(mockStartPairing).not.toHaveBeenCalled();
  });

  it.each([["27.0", 1], ["26.5", 0]])("acts out Apple's Add page as iOS %s shows it", async (version, lockedRow) => {
    mockSettings.bundled = true;
    iosVersion.mockReturnValue(version);
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Add Shortcut")).toBeTruthy();
    // Shortcuts offers Replace, but it leaves both copies.
    expect(screen.getByText("Replace")).toBeTruthy();
    expect(screen.queryAllByText("Can Run When Locked", { includeHiddenElements: true })).toHaveLength(lockedRow);
    await press("Next step");
    expect(screen.getByText("All Shortcuts", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryAllByText("Select", { includeHiddenElements: true })).toHaveLength(lockedRow);
  });

  it("shows no picture on older iPhones, whose page was never checked", async () => {
    iosVersion.mockReturnValue("17.5");
    await render(<AutomaticTracking />);
    expect(await screen.findByRole("button", { name: "Add the shortcut" })).toBeTruthy();
    expect(inPicture("shortcuts-picture")).toBe(0);
  });

  it("makes an older copy be replaced once the shortcut ships its automation", async () => {
    mockSettings.bundled = true;
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/Delete any older OneLedger Capture/)).toBeTruthy();
    expect(screen.getByText("I already have it")).toBeTruthy();
  });

  it("says when the link cannot be opened and does not offer to continue as added", async () => {
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error("no handler"));
    await render(<AutomaticTracking />);
    await press("Add the shortcut");
    expect(await screen.findByText(/Couldn’t open the shortcut/)).toBeTruthy();
    expect(screen.queryByText("I’ve added the shortcut")).toBeNull();
  });

  it("offers web setup when the build has no install link", async () => {
    mockSettings.url = "";
    await render(<AutomaticTracking />);
    await press("Set up on the web");
    expect(Linking.openURL).toHaveBeenLastCalledWith("https://web.test/integrations/connections/pair");
  });
});

describe("step 2: check the shortcut", () => {
  it("connects with one tap without showing the code, and asks Shortcuts to come back", async () => {
    await toCheck();
    await press("Verify shortcut");
    expect(mockStartPairing).toHaveBeenCalledWith(account);
    expect(Linking.openURL).toHaveBeenLastCalledWith(runUrl("olp_TESTTOKEN123"));
    expect(screen.queryByText(/olp_/)).toBeNull();
  });

  it("does not pass while the server has seen nothing, then offers another try", async () => {
    await toCheck();
    await press("Verify shortcut");
    await tick(9_000);
    expect(screen.queryByText("OneLedger couldn’t check the shortcut")).toBeNull();
    await tick(15_000);
    expect(screen.getByText("OneLedger couldn’t check the shortcut")).toBeTruthy();
    expect(screen.queryByText("Turn on automatic tracking")).toBeNull();
    await press("Try again");
    expect(mockStartPairing).toHaveBeenCalledTimes(2);
  });

  it("runs the connection test once paired, and needs the server to accept it", async () => {
    await toCheck();
    await press("Verify shortcut");
    mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
    await tick(3_100);
    expect(mockSaveId).toHaveBeenCalledWith("cred-9");
    expect(Linking.openURL).toHaveBeenLastCalledWith(runUrl("oneledger%3Atest"));
    await tick(6_000);
    expect(screen.queryByText("Turn on automatic tracking")).toBeNull();
    mockDeliveryStatus.mockResolvedValue(evidence({ testAt: new Date().toISOString() }));
    await tick(3_100);
    expect(await screen.findByText("Turn on automatic tracking")).toBeTruthy();
  });

  it("retries only the test when this iPhone is already paired", async () => {
    await toCheck();
    await press("Verify shortcut");
    mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
    await tick(3_100);
    mockDeliveryStatus.mockResolvedValue(evidence({ rejection: { created_at: new Date().toISOString(), reason_code: "INVALID_CAPTURE_PAYLOAD" } }));
    await tick(3_100);
    expect(screen.getByText(/turned away/)).toBeTruthy();
    await press("Try again");
    expect(mockStartPairing).toHaveBeenCalledTimes(1);
    expect(Linking.openURL).toHaveBeenLastCalledWith(runUrl("oneledger%3Atest"));
    // The same old rejection does not fail the retry on its own.
    await tick(3_100);
    expect(screen.queryByText("OneLedger couldn’t check the shortcut")).toBeNull();
  });

  it("does not count time spent in Shortcuts as a stall", async () => {
    let onChange: (state: string) => void = () => {};
    jest.spyOn(AppState, "addEventListener").mockImplementation(((_: string, listener: (s: string) => void) => {
      onChange = listener;
      return { remove: () => {} };
    }) as never);
    await toCheck();
    await press("Verify shortcut");
    await act(async () => { jest.setSystemTime(Date.now() + 60_000); onChange("active"); });
    await tick(3_100);
    expect(screen.queryByText("OneLedger couldn’t check the shortcut")).toBeNull();
    await tick(21_000);
    expect(screen.getByText("OneLedger couldn’t check the shortcut")).toBeTruthy();
  });

  it("shows a failure straight away when Shortcuts cannot be opened", async () => {
    await toCheck();
    (Linking.openURL as jest.Mock).mockRejectedValue(new Error("no handler"));
    await press("Verify shortcut");
    expect(await screen.findByText("OneLedger couldn’t check the shortcut")).toBeTruthy();
    await press("Add the shortcut again");
    expect(await screen.findByRole("button", { name: "Add the shortcut" })).toBeTruthy();
  });

  it("shows why a check could not start", async () => {
    mockStartPairing.mockResolvedValue({ ok: false, message: "Only the account owner can connect a phone." });
    await toCheck();
    await press("Verify shortcut");
    expect(await screen.findByText("Only the account owner can connect a phone.")).toBeTruthy();
  });

  it("explains a thrown network error", async () => {
    mockStartPairing.mockRejectedValue(new Error("offline"));
    await toCheck();
    await press("Verify shortcut");
    expect(await screen.findByText(/Couldn’t start the check/)).toBeTruthy();
  });

  it("asks for the account only when there is more than one", async () => {
    await toCheck();
    expect(screen.queryByText("Which account are these messages for?")).toBeNull();
    await screen.unmount();
    mockListAccounts.mockResolvedValue({ ok: true, accounts: [account, { ...account, id: "a2", name: "Second" }] });
    await toCheck();
    expect(await screen.findByText("Which account are these messages for?")).toBeTruthy();
  });

  it("explains when there is no MoMo account yet", async () => {
    mockListAccounts.mockResolvedValue({ ok: true, accounts: [] });
    await toCheck();
    expect(await screen.findByText(/Add your MTN MoMo account/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Verify shortcut" }).props.accessibilityState.disabled).toBe(true);
  });
});

describe("coming back from Shortcuts", () => {
  const comeBack = (outcome: string) => act(async () => {
    expect(redirectSystemPath({ path: `oneledger://shortcuts/${outcome}`, initial: false })).toBeNull();
  });

  it("stays on the check, says it is working, and finishes", async () => {
    await toCheck();
    await press("Verify shortcut");
    mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
    await comeBack("done");
    expect(screen.getByText("Check your shortcut")).toBeTruthy();
    expect(screen.getByText(/Checking that messages get through/)).toBeTruthy();
    expect(Linking.openURL).toHaveBeenLastCalledWith(runUrl("oneledger%3Atest"));
    mockDeliveryStatus.mockResolvedValue(evidence({ testAt: new Date().toISOString() }));
    await comeBack("done");
    expect(await screen.findByText("Turn on automatic tracking")).toBeTruthy();
    expect(mockPending.current).toBeNull();
  });

  it.each([["cancelled", /stopped before it finished/], ["failed", /couldn’t run OneLedger Capture/]])("says so straight away when the run %s", async (outcome, text) => {
    await toCheck();
    await press("Verify shortcut");
    await comeBack(outcome);
    expect(await screen.findByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("believes the server over a failed run", async () => {
    mockLoadId.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    await press("Verify shortcut");
    mockDeliveryStatus.mockResolvedValue(evidence({ testAt: new Date().toISOString() }));
    await comeBack("failed");
    expect(await screen.findByText("Turn on automatic tracking")).toBeTruthy();
  });

  it("picks the check up again when iOS closed the app in between", async () => {
    mockPending.current = { sessionId: "s1", expiresAtIso: new Date(Date.now() + 300_000).toISOString() };
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Check your shortcut")).toBeTruthy();
    expect(screen.getByText("Connecting this iPhone…")).toBeTruthy();
    mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
    await tick(3_100);
    expect(mockSaveId).toHaveBeenCalledWith("cred-9");
    expect(mockStartPairing).not.toHaveBeenCalled();
  });

  it("keeps a connection that finished while the app was closed", async () => {
    mockPending.current = { sessionId: "s1", expiresAtIso: new Date(Date.now() + 300_000).toISOString() };
    mockPairingStatus.mockResolvedValue({ status: "consumed", deviceCredentialId: "cred-9" });
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/This iPhone is connected/)).toBeTruthy();
    expect(mockSaveId).toHaveBeenCalledWith("cred-9");
    expect(mockPending.current).toBeNull();
    await press("Verify shortcut");
    expect(mockStartPairing).not.toHaveBeenCalled();
  });
});

describe("step 3: turn it on", () => {
  it("does not restart a saved connection when its status is temporarily unavailable", async () => {
    mockLoadId.mockResolvedValue("cred-9");
    mockDeviceStatus.mockRejectedValueOnce(new Error("network unavailable"));
    mockLoadDone.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Couldn't check your saved tracking setup. Please try again.")).toBeTruthy();
    expect(screen.queryByText("I already have it")).toBeNull();
    await press("Try again");
    expect(await screen.findByText("You’re all set")).toBeTruthy();
    expect(mockClearId).not.toHaveBeenCalled();
    expect(mockStartPairing).not.toHaveBeenCalled();
  });
  it("shows the manual steps while the published shortcut has no automation", async () => {
    await toTurnOn();
    expect(screen.getByText(/Message contains RWF|Message Contains/)).toBeTruthy();
    expect(screen.queryByText("I don’t see it")).toBeNull();
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://");
    await press("I’ve turned it on");
    expect(mockSaveDone).toHaveBeenCalledWith("cred-9");
    expect(await screen.findByText("You’re all set")).toBeTruthy();
    await press("Done");
    expect(router.back).toHaveBeenCalled();
  });

  it("is a single switch once the shortcut ships with the automation, with the steps as a fallback", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    expect(screen.getByText("grey switch")).toBeTruthy();
    expect(screen.queryByText("It’s already on")).toBeNull();
    expect(screen.queryByText("1.")).toBeNull();
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://automations");
    await press("I’ve turned it on");
    expect(await screen.findByText("You’re all set")).toBeTruthy();
  });

  it("acts out making the automation by hand on iOS 26, and opens the Automation list", async () => {
    mockSettings.bundled = true;
    iosVersion.mockReturnValue("26.5");
    await toTurnOn();
    expect(screen.queryByText("grey switch")).toBeNull();
    expect(screen.queryByText("Can’t find the switch?")).toBeNull();
    expect(screen.queryByText("1.")).toBeNull();
    expect(screen.getAllByText("New Automation", { includeHiddenElements: true })).toHaveLength(2);
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://automations");
    await press("I’ve turned it on");
    expect(await screen.findByText("You’re all set")).toBeTruthy();
  });

  it("shows Run After Confirmation being changed, and ends without a switch, on iOS 26", async () => {
    iosVersion.mockReturnValue("26.5");
    const said = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
    await toTurnOn();
    await press("Next step");
    expect(said).toHaveBeenLastCalledWith("Find Message and tap it. Scroll down if you don’t see it.");
    for (let i = 0; i < 3; i++) await press("Next step");
    expect(screen.getByText("Step 5 of 8", { includeHiddenElements: true })).toBeTruthy();
    expect(inPicture("run-confirm")).toBe(1);
    await press("Next step");
    expect(inPicture("run-now")).toBe(1);
    await press("Next step");
    await press("Next step");
    expect(screen.getByText("Step 8 of 8", { includeHiddenElements: true })).toBeTruthy();
    expect(inPicture("switch-on") + inPicture("switch-off")).toBe(0);
  });

  it("changes the page and its instruction together on iOS 26", async () => {
    iosVersion.mockReturnValue("26.5");
    await toTurnOn();
    await tick(3_700);
    expect(screen.getByText("No Automations", { includeHiddenElements: true })).toBeTruthy();
    await tick(200);
    expect(screen.queryByText("No Automations", { includeHiddenElements: true })).toBeNull();
    expect(screen.getByText("Step 2 of 8", { includeHiddenElements: true })).toBeTruthy();
  });

  it("acts out Apple's iOS 18 Add page, without the warning about Replace", async () => {
    mockSettings.bundled = true;
    iosVersion.mockReturnValue("18.6");
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Appears on Apple Watch", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Cancel", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("Replace")).toBeNull();
    await press("Next step");
    expect(screen.getByText("All Shortcuts", { includeHiddenElements: true })).toBeTruthy();
  });

  it("acts out making the automation on iOS 18, on its own pages", async () => {
    mockSettings.bundled = true;
    iosVersion.mockReturnValue("18.6");
    await toTurnOn();
    expect(screen.queryByText("1.")).toBeNull();
    await press("Next step");
    // Only iOS 18's list has this row.
    expect(screen.getByText("Before I Commute", { includeHiddenElements: true })).toBeTruthy();
    for (let i = 0; i < 4; i++) await press("Next step");
    expect(inPicture("run-now")).toBe(1);
    await press("Next step");
    expect(screen.getByText("New Blank", { includeHiddenElements: true })).toBeTruthy();
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://automations");
  });

  it("keeps the written steps on an iPhone whose pages were never seen", async () => {
    mockSettings.bundled = true;
    iosVersion.mockReturnValue("17.5");
    await toTurnOn();
    expect(screen.queryByText("grey switch")).toBeNull();
    expect(screen.getByText("1.")).toBeTruthy();
    expect(screen.getByText("It’s already on")).toBeTruthy();
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://");
  });

  it("offers the way through the shortcut's Edit page if the switch isn't found", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    await press("Can’t find the switch?");
    expect(screen.getByText("Edit")).toBeTruthy();
    expect(screen.queryByText("grey switch")).toBeNull();
    await press("Open the shortcut");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://open-shortcut?name=OneLedger%20Capture");
    expect(screen.getByText("I’ve turned it on")).toBeTruthy();
    await press("Hide steps");
    expect(screen.queryByText("Edit")).toBeNull();
    expect(screen.getByText("grey switch")).toBeTruthy();
  });

  it("acts out the switch: grey, pressed, then green, and round again", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    expect(inPicture("switch-off")).toBe(1);
    await tick(1_100);
    expect(inPicture("switch-on")).toBe(1);
    expect(screen.getByText("Step 1 of 2", { includeHiddenElements: true })).toBeTruthy();
    await tick(3_600);
    expect(screen.getByText("Step 2 of 2", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByText("Green")).toBeTruthy();
    await tick(4_700);
    expect(screen.getByText("Step 1 of 2", { includeHiddenElements: true })).toBeTruthy();
    expect(inPicture("switch-off")).toBe(1);
  });

  it("can be paused and walked through by hand, showing Confirm Before Run only once Automation is on", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    await press("Can’t find the switch?");
    await press("Pause");
    await tick(20_000);
    expect(screen.getByText("Step 1 of 4", { includeHiddenElements: true })).toBeTruthy();
    await press("Next step");
    await press("Next step");
    expect(inPicture("switch-off")).toBe(1);
    expect(screen.queryByText("Confirm Before Run", { includeHiddenElements: true })).toBeNull();
    await press("Next step");
    expect(inPicture("switch-on")).toBe(1);
    // Named in the caption and drawn in the picture, still off.
    expect(screen.getAllByText("Confirm Before Run", { includeHiddenElements: true })).toHaveLength(2);
    expect(inPicture("switch-off")).toBe(1);
  });

  it("never leaves the finger on Confirm Before Run when the page moves up", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    await press("Can’t find the switch?");
    await tick(4_600);
    await tick(4_600);
    expect(screen.getByText("Step 3 of 4", { includeHiddenElements: true })).toBeTruthy();
    const handTop = () => StyleSheet.flatten(screen.getByTestId("finger", { includeHiddenElements: true }).props.style).top;
    const before = handTop();
    await tick(1_100);
    expect(handTop()).toBe(before - 42);
  });

  it("keeps still while a screen reader is on", async () => {
    jest.spyOn(AccessibilityInfo, "isScreenReaderEnabled").mockResolvedValue(true);
    mockSettings.bundled = true;
    await toTurnOn();
    await tick(20_000);
    expect(screen.getByText("Step 1 of 2", { includeHiddenElements: true })).toBeTruthy();
    expect(inPicture("switch-off")).toBe(1);
  });

  it("keeps the manual steps behind that if the automation is missing", async () => {
    mockSettings.bundled = true;
    await toTurnOn();
    await press("Can’t find the switch?");
    await press("No automation there?");
    expect(screen.getAllByText("1.")).toHaveLength(1);
    expect(screen.getByText(/Message contains RWF/)).toBeTruthy();
  });
});

describe("coming back later", () => {
  beforeEach(() => mockLoadId.mockResolvedValue("cred-9"));

  it("resumes into the test when it never passed, without pairing again", async () => {
    await render(<AutomaticTracking />);
    await screen.findByText("Check your shortcut");
    await press("Verify shortcut");
    expect(Linking.openURL).toHaveBeenLastCalledWith(runUrl("oneledger%3Atest"));
    expect(mockStartPairing).not.toHaveBeenCalled();
  });

  it("reopens the last step when the test passed but it was never confirmed", async () => {
    mockDeliveryStatus.mockResolvedValue(evidence({ testAt: new Date().toISOString() }));
    await render(<AutomaticTracking />);
    expect(await screen.findByText("Turn on automatic tracking")).toBeTruthy();
  });

  it("shows all set once confirmed, without claiming a message arrived", async () => {
    mockLoadDone.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    expect(await screen.findByText("You’re all set")).toBeTruthy();
    expect(screen.getByText(/next mobile money message will confirm it/)).toBeTruthy();
    expect(screen.queryByText(/Last message received/)).toBeNull();
  });

  it("shows all set and the last message when real messages are arriving", async () => {
    mockDeliveryStatus.mockResolvedValue(evidence({ captureAt: new Date().toISOString() }));
    await render(<AutomaticTracking />);
    expect(await screen.findByText(/Last message received/)).toBeTruthy();
  });

  it("starts over on Restart, and offers help on request", async () => {
    mockLoadDone.mockResolvedValue("cred-9");
    await render(<AutomaticTracking />);
    await press("Not working?");
    expect(screen.getByText("It asks me to confirm every time")).toBeTruthy();
    await press("Restart");
    expect(mockClearId).toHaveBeenCalled();
    expect(await screen.findByRole("button", { name: "Add the shortcut" })).toBeTruthy();
  });

  it("starts from the top when the remembered connection was revoked", async () => {
    mockDeviceStatus.mockResolvedValue({ ...active, status: "revoked" });
    await render(<AutomaticTracking />);
    expect(await screen.findByText("I already have it")).toBeTruthy();
  });
});

describe("disconnecting this iPhone", () => {
  /** Opens the question and answers it with the button named. */
  async function answer(button: string) {
    mockLoadId.mockResolvedValue("cred-9");
    mockLoadDone.mockResolvedValue("cred-9");
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await render(<AutomaticTracking />);
    await press("Disconnect this iPhone");
    expect(mockDisconnect).not.toHaveBeenCalled();
    const choice = alert.mock.calls[0][2]!.find((b) => b.text === button)!;
    await act(async () => { choice.onPress?.(); });
  }

  it("asks first, turns the key off on the server, then says how to remove the Shortcut", async () => {
    mockDisconnect.mockResolvedValue(true);
    await answer("Disconnect");
    expect(mockDisconnect).toHaveBeenCalledWith("cred-9");
    expect(await screen.findByText("Tracking is off")).toBeTruthy();
    expect(screen.getByText(/The shortcut is still on your iPhone/)).toBeTruthy();
    expect(mockClearId).toHaveBeenCalled();
    expect(mockAgreed.current).toBe(false);
    await press("Open Shortcuts");
    expect(Linking.openURL).toHaveBeenLastCalledWith("shortcuts://");
    await press("Done");
    expect(router.back).toHaveBeenCalled();
  });

  it("does nothing on Cancel", async () => {
    await answer("Cancel");
    expect(mockDisconnect).not.toHaveBeenCalled();
    expect(screen.getByText("You’re all set")).toBeTruthy();
  });

  it("keeps the connection on this phone when the server did not turn the key off", async () => {
    mockDisconnect.mockResolvedValue(false);
    await answer("Disconnect");
    expect(await screen.findByText(/Couldn’t disconnect this iPhone/)).toBeTruthy();
    expect(mockClearId).not.toHaveBeenCalled();
    expect(screen.getByText("You’re all set")).toBeTruthy();
  });
});
