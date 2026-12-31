import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { AppState, Linking, Platform } from "react-native";

import Connect from "@/app/(app)/connect";
import type { CaptureHealth } from "@/features/capture/capture";
import { resetRouterMock, router, setParams } from "@/test/router-mock";

const mockHealth = jest.fn();
const mockPair = jest.fn();
const mockSendTest = jest.fn();
const mockOpenAccessSettings = jest.fn();
const mockListAccounts = jest.fn();
const mockConnectThisPhone = jest.fn();
const flags = { supported: true };

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/capture/capture", () => ({
  captureIsDemo: false,
  get captureSupported() {
    return flags.supported;
  },
  getCaptureHealth: () => mockHealth(),
  pairDevice: (input: string) => mockPair(input),
  sendCaptureTest: () => mockSendTest(),
  openNotificationAccessSettings: () => mockOpenAccessSettings(),
}));
jest.mock("@/features/pairing/pairing", () => ({
  listPairableAccounts: () => mockListAccounts(),
  connectThisPhone: (account: unknown) => mockConnectThisPhone(account),
}));
const mockRecordConsent = jest.fn();
jest.mock("@/features/capture/consent", () => ({ recordTrackingConsent: (...args: unknown[]) => mockRecordConsent(...args) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "user-1" }));
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://app.example.test" } }));

const account = { id: "a1", name: "MTN MoMo", provider: "mtn_momo", workspaceId: "w1" };
const health = (over: Partial<CaptureHealth> = {}): CaptureHealth => ({
  state: "setup_required",
  detail: "Not connected yet.",
  paired: false,
  notificationAccessGranted: false,
  lastSuccessAtMs: 0,
  pendingCount: 0,
  deadCount: 0,
  ...over,
});

let appState: ((s: string) => void) | undefined;

beforeEach(() => {
  resetRouterMock();
  [mockHealth, mockPair, mockSendTest, mockOpenAccessSettings, mockListAccounts, mockConnectThisPhone, mockRecordConsent].forEach((m) =>
    m.mockReset(),
  );
  flags.supported = true;
  mockHealth.mockResolvedValue(health());
  mockListAccounts.mockResolvedValue({ ok: true, accounts: [account] });
  appState = undefined;
  jest.spyOn(AppState, "addEventListener").mockImplementation(((_t: string, handler: (s: string) => void) => {
    appState = handler;
    return { remove: jest.fn() };
  }) as never);
  jest.spyOn(Linking, "openURL").mockResolvedValue(true as never);
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined as never);
});
afterEach(() => jest.restoreAllMocks());

async function acceptDisclosure() {
  await fireEvent.press(await screen.findByText("I agree, continue"));
}

describe("Connect wizard: disclosure and connecting", () => {
  it("starts with a plain disclosure of what is read, sent and kept", async () => {
    await render(<Connect />);
    expect(await screen.findByText("What it reads")).toBeTruthy();
    expect(screen.getByText("What is sent to OneLedger")).toBeTruthy();
    expect(screen.getByText("What stays on your phone")).toBeTruthy();
    expect(screen.getByText(/does not read your SMS inbox/)).toBeTruthy();
    // Every kind of message that is sent is named, not MoMo alone.
    expect(screen.getByText(/MTN MoMo, Airtel Money, bank alerts and electricity token receipts/)).toBeTruthy();
    expect(screen.getByText(/whole text of the message/)).toBeTruthy();
    expect(screen.getByText(/Signing out of OneLedger also stops it/)).toBeTruthy();
    expect(mockRecordConsent).not.toHaveBeenCalled();
    expect(screen.getByText("Step 1 of 3")).toBeTruthy();
    // Nothing is connected or enabled before the person agrees.
    expect(mockConnectThisPhone).not.toHaveBeenCalled();
    expect(mockOpenAccessSettings).not.toHaveBeenCalled();
  });

  it("leaves without enabling anything when the person says not now", async () => {
    await render(<Connect />);
    await fireEvent.press(await screen.findByText("Not now"));
    expect(router.back).toHaveBeenCalled();
    expect(mockRecordConsent).not.toHaveBeenCalled();
  });

  it("records the agreement, for this person and language, when they agree", async () => {
    await render(<Connect />);
    await acceptDisclosure();
    expect(mockRecordConsent).toHaveBeenCalledWith("user-1", "en");
  });

  it("connects this phone to the chosen account, then moves on to allowing access", async () => {
    mockConnectThisPhone.mockResolvedValue({ ok: true });
    await render(<Connect />);
    await acceptDisclosure();

    expect(await screen.findByText("MTN MoMo")).toBeTruthy();
    expect(screen.queryByText("Which account are these messages for?")).toBeNull();
    mockHealth.mockResolvedValue(health({ paired: true, state: "permission_required" }));
    await fireEvent.press(screen.getByRole("button", { name: "Connect this phone" }));

    await waitFor(() => expect(mockConnectThisPhone).toHaveBeenCalledWith(account));
    expect(await screen.findByText("Open notification settings")).toBeTruthy();
  });

  it("asks which account only when there is more than one", async () => {
    mockListAccounts.mockResolvedValue({ ok: true, accounts: [account, { ...account, id: "a2", name: "Second" }] });
    await render(<Connect />);
    await acceptDisclosure();
    expect(await screen.findByText("Which account are these messages for?")).toBeTruthy();
  });

  it("shows why connecting failed and stays on the step", async () => {
    mockConnectThisPhone.mockResolvedValue({ ok: false, message: "Couldn't reach OneLedger." });
    await render(<Connect />);
    await acceptDisclosure();
    await screen.findByText("MTN MoMo");
    await fireEvent.press(screen.getByRole("button", { name: "Connect this phone" }));
    expect(await screen.findByText("Couldn't reach OneLedger.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Connect this phone" })).toBeTruthy();
  });

  it("adds a missing MoMo account inside the app, and sees it on the way back", async () => {
    mockListAccounts.mockResolvedValue({ ok: true, accounts: [] });
    await render(<Connect />);
    await acceptDisclosure();
    expect(await screen.findByText("No MTN MoMo account yet")).toBeTruthy();
    await fireEvent.press(screen.getByText("Add an MTN MoMo account"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/accounts", params: { add: "1" } });

    mockListAccounts.mockResolvedValue({ ok: true, accounts: [account] });
    await act(async () => appState?.("active"));
    expect(await screen.findByRole("button", { name: "Connect this phone" })).toBeEnabled();
  });

  it("offers another try when the accounts could not be read", async () => {
    mockListAccounts.mockResolvedValue({ ok: false, message: "Couldn't load your accounts." });
    await render(<Connect />);
    await acceptDisclosure();
    expect(await screen.findByText("Couldn't load your accounts.")).toBeTruthy();
    mockListAccounts.mockResolvedValue({ ok: true, accounts: [account] });
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByRole("button", { name: "Connect this phone" })).toBeEnabled();
  });

  it("shows the reason when accounts cannot be loaded", async () => {
    mockListAccounts.mockResolvedValue({ ok: false, message: "Couldn't load your accounts. Try again." });
    await render(<Connect />);
    await acceptDisclosure();
    expect(await screen.findByText("Couldn't load your accounts. Try again.")).toBeTruthy();
  });
});

describe("Connect wizard: connecting with a code", () => {
  it("pairs with a pasted code, trimmed", async () => {
    mockPair.mockResolvedValue({ ok: true });
    await render(<Connect />);
    await acceptDisclosure();
    await fireEvent.press(await screen.findByText("I have a code from the web"));
    await fireEvent.changeText(screen.getByLabelText("Code from OneLedger on the web"), "  olp_abc123  ");
    await fireEvent.press(screen.getByText("Connect with this code"));
    await waitFor(() => expect(mockPair).toHaveBeenCalledWith("olp_abc123"));
  });

  it("asks for a code when the field is empty", async () => {
    await render(<Connect />);
    await acceptDisclosure();
    await fireEvent.press(await screen.findByText("I have a code from the web"));
    await fireEvent.press(screen.getByText("Connect with this code"));
    expect(await screen.findByText("Enter the code shown in OneLedger on the web.")).toBeTruthy();
    expect(mockPair).not.toHaveBeenCalled();
  });

  it("prefills the code from a link", async () => {
    setParams({ code: "olp_fromlink" });
    await render(<Connect />);
    await acceptDisclosure();
    const field = await screen.findByLabelText("Code from OneLedger on the web");
    expect(field.props.value).toBe("olp_fromlink");
  });

  it("shows the engine's reason when a code is refused", async () => {
    mockPair.mockResolvedValue({ ok: false, message: "That code has expired." });
    await render(<Connect />);
    await acceptDisclosure();
    await fireEvent.press(await screen.findByText("I have a code from the web"));
    await fireEvent.changeText(screen.getByLabelText("Code from OneLedger on the web"), "olp_old");
    await fireEvent.press(screen.getByText("Connect with this code"));
    expect(await screen.findByText("That code has expired.")).toBeTruthy();
  });
});

describe("Connect wizard: resuming from real state", () => {
  it("tells a disconnected phone to connect again", async () => {
    mockHealth.mockResolvedValue(health({ paired: true, state: "reauthentication_required" }));
    await render(<Connect />);
    await acceptDisclosure();
    expect(await screen.findByText(/This phone was disconnected from OneLedger/)).toBeTruthy();
  });

  it("walks through allowing notification access, with help for the greyed-out switch", async () => {
    mockHealth.mockResolvedValue(health({ paired: true, state: "permission_required" }));
    await render(<Connect />);

    await fireEvent.press(await screen.findByText("Open notification settings"));
    expect(mockOpenAccessSettings).toHaveBeenCalled();

    await fireEvent.press(screen.getByText("The switch is greyed out"));
    expect(screen.getByText(/Allow restricted settings/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Open app settings"));
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it("re-checks when the person returns from system settings", async () => {
    mockHealth.mockResolvedValue(health({ paired: true, state: "permission_required" }));
    await render(<Connect />);
    await screen.findByText("Open notification settings");

    mockHealth.mockResolvedValue(health({ paired: true, notificationAccessGranted: true, state: "active" }));
    await act(async () => {
      appState!("active");
    });
    expect(await screen.findByText("You’re all set")).toBeTruthy();
  });

  it("lands straight on the finished state once everything is in place", async () => {
    mockHealth.mockResolvedValue(health({ paired: true, notificationAccessGranted: true, state: "active" }));
    await render(<Connect />);
    expect(await screen.findByText("You’re all set")).toBeTruthy();
    expect(screen.queryByText(/Step \d of/)).toBeNull();
  });

  it("does not claim all set while messages cannot be delivered", async () => {
    mockHealth.mockResolvedValue(
      health({ paired: true, notificationAccessGranted: true, state: "send_failed_permanent", detail: "1 message(s) couldn't be delivered." }),
    );
    await render(<Connect />);
    expect(await screen.findByText("Needs attention")).toBeTruthy();
    expect(screen.getByText("1 message(s) couldn't be delivered.")).toBeTruthy();
    expect(screen.queryByText("You’re all set")).toBeNull();
  });
});

describe("Connect wizard: the finished state", () => {
  beforeEach(() => {
    mockHealth.mockResolvedValue(health({ paired: true, notificationAccessGranted: true, state: "active" }));
  });

  it("keeps the battery advice, with a way to the app's settings", async () => {
    await render(<Connect />);
    await fireEvent.press(await screen.findByText("Show me how"));
    expect(screen.getByText(/Choose Unrestricted/)).toBeTruthy();
    expect(screen.getByText(/Auto-start/)).toBeTruthy();
    await fireEvent.press(screen.getByText("Open app settings"));
    expect(Linking.openSettings).toHaveBeenCalled();
  });

  it("sends a test and confirms OneLedger received it", async () => {
    mockSendTest.mockResolvedValue("ok");
    await render(<Connect />);
    await fireEvent.press(await screen.findByText("Send a test"));
    expect(await screen.findByText("Test sent. OneLedger received it.")).toBeTruthy();
  });

  it("says plainly when the test did not get through", async () => {
    mockSendTest.mockResolvedValue("unreachable");
    await render(<Connect />);
    await fireEvent.press(await screen.findByText("Send a test"));
    expect(await screen.findByText("The test didn't get through. Check your connection and try again.")).toBeTruthy();
  });

  it("finishes", async () => {
    await render(<Connect />);
    await fireEvent.press(await screen.findByText("Done"));
    expect(router.back).toHaveBeenCalled();
  });
});

describe("Connect wizard: where Automatic Tracking is not available", () => {
  beforeEach(() => {
    flags.supported = false;
  });

  it("sends an iPhone to the Shortcuts guide", async () => {
    await render(<Connect />);
    expect(await screen.findByText("iPhone uses a Shortcut")).toBeTruthy();
    await fireEvent.press(screen.getByText("Set up on iPhone"));
    expect(router.replace).toHaveBeenCalledWith("/shortcuts");
  });

  it("explains it is not available on other devices", async () => {
    jest.replaceProperty(Platform, "OS", "web");
    await render(<Connect />);
    expect(await screen.findByText("Not available on this device")).toBeTruthy();
    expect(screen.queryByText("Set up on iPhone")).toBeNull();
  });
});
