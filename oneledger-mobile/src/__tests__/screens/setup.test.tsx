import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Platform } from "react-native";

import Setup from "@/app/setup";
import { takeAfterSetupRoute } from "@/features/onboarding/after-setup";

const mockRefresh = jest.fn();
const calls: string[] = [];
const ok = (name: string) => jest.fn(async (..._a: unknown[]) => { calls.push(name); return { ok: true as const }; });
const mockProfile = ok("profile");
const mockPrefs = ok("preferences");
const mockIntent = ok("intent");
const mockComplete = ok("complete");
const mockHasAccount = jest.fn();
const mockCreateAccount = ok("account");
let mockLoading = false;
const mockPairable = jest.fn();
const mockEngine = { supported: false };

jest.mock("@/features/capture/capture", () => ({
  get captureSupported() {
    return mockEngine.supported;
  },
}));
jest.mock("@/features/pairing/pairing", () => ({ listPairableAccounts: () => mockPairable() }));

jest.mock("@/features/onboarding/service", () => ({
  saveProfile: (x: unknown) => mockProfile(x),
  savePreferences: (x: unknown) => mockPrefs(x),
  saveIntent: (x: unknown) => mockIntent(x),
  completeSetup: () => mockComplete(),
  hasAccount: () => mockHasAccount(),
  createFirstAccount: (x: unknown) => mockCreateAccount(x),
  ACCOUNT_PROVIDERS: [
    { value: "mtn_momo", label: "MTN MoMo", name: "MTN MoMo (Primary)" },
    { value: "airtel_money", label: "Airtel Money", name: "Airtel Money (Primary)" },
    { value: "bank", label: "Bank", name: "Bank account" },
    { value: "other", label: "Other", name: "My account" },
  ],
}));
jest.mock("@/features/onboarding/SetupGate", () => ({
  useSetupGate: () => ({ loading: mockLoading, state: { step: "profile", firstName: "", lastName: "", countryCode: "RW", currency: null, timezone: null, locale: null }, refresh: () => mockRefresh() }),
}));

beforeEach(() => {
  calls.length = 0;
  [mockProfile, mockPrefs, mockIntent, mockComplete, mockRefresh, mockHasAccount, mockCreateAccount].forEach((m) => m.mockClear());
  mockHasAccount.mockResolvedValue(true);
  mockLoading = false;
  mockEngine.supported = false;
  mockPairable.mockReset().mockResolvedValue({ ok: true, accounts: [{ id: "a1" }] });
  takeAfterSetupRoute();
});

async function toTracking() {
  await render(<Setup />);
  await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("How should your money read?");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("How will you use OneLedger?");
  await fireEvent.press(screen.getByRole("radio", { name: /Household/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("Track your mobile money automatically");
}

describe("Account setup in the app", () => {
  it("asks the questions in order, saving each one", async () => {
    await toTracking();
    expect(calls).toEqual(["profile", "preferences", "intent"]);
    expect(mockProfile).toHaveBeenCalledWith({ firstName: "Cielo", lastName: "", countryCode: "RW", locale: "en" });
    expect(mockPrefs).toHaveBeenCalledWith({ currency: "RWF", timezone: "Africa/Kigali", locale: "en" });
    expect(mockIntent).toHaveBeenCalledWith("household");
  });

  it("will not go on without a first name", async () => {
    const { saveProfile } = jest.requireActual("@/features/onboarding/service");
    expect(await saveProfile({ firstName: " ", lastName: "", countryCode: "RW", locale: "en" })).toEqual({ ok: false, message: "Enter a first name of 80 characters or fewer." });
  });

  it("lets the person skip Automatic Tracking, and finishes", async () => {
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(takeAfterSetupRoute()).toBeNull();
  });

  it("opens the tracking setup after finishing when the person already has an account", async () => {
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(mockComplete).toHaveBeenCalledTimes(1);
    expect(takeAfterSetupRoute()).toBe("/shortcuts");
  });

  it("asks for an account first when there is none, then goes on to the tracking setup", async () => {
    mockHasAccount.mockResolvedValue(false);
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await screen.findByText("Which account are your messages for?");
    expect(mockComplete).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("radio", { name: "Airtel Money" }));
    expect(screen.getByLabelText("Account name").props.value).toBe("Airtel Money (Primary)");
    await fireEvent.press(screen.getByRole("button", { name: "Add account and continue" }));
    await waitFor(() => expect(mockCreateAccount).toHaveBeenCalledWith({ name: "Airtel Money (Primary)", provider: "airtel_money", currency: "RWF" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(takeAfterSetupRoute()).toBe("/shortcuts");
  });

  it("lets the person skip at the account step too, and finishes", async () => {
    mockHasAccount.mockResolvedValue(false);
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await screen.findByText("Which account are your messages for?");
    await fireEvent.press(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockCreateAccount).not.toHaveBeenCalled();
    expect(takeAfterSetupRoute()).toBeNull();
  });

  it("marks the chosen country, language and intent so the choice is clear", async () => {
    await render(<Setup />);
    expect(screen.getByRole("radio", { name: "Rwanda" }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole("radio", { name: "Kenya" }));
    expect(screen.getByRole("radio", { name: "Kenya" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByRole("radio", { name: "Rwanda" }).props.accessibilityState).toMatchObject({ selected: false });
    await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
    expect(screen.getByRole("radio", { name: "Français" }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it("follows the country with its currency and time zone", async () => {
    await render(<Setup />);
    await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
    await fireEvent.press(screen.getByRole("radio", { name: "Kenya" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    await screen.findByText("How should your money read?");
    expect(screen.getByRole("radio", { name: "KES" }).props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText("Nairobi (East Africa)")).toBeTruthy();
  });

  it("holds a spinner, not a half-empty form, while it learns where the person is", async () => {
    mockLoading = true;
    await render(<Setup />);
    expect(screen.getByLabelText("Loading")).toBeTruthy();
    expect(screen.queryByText("What should we call you?")).toBeNull();
  });

  it("shows the problem and stays put when a step can't be saved", async () => {
    await render(<Setup />);
    await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
    mockProfile.mockImplementationOnce(async () => ({ ok: false as const, message: "Could not save your profile. Try again." }) as never);
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Could not save your profile. Try again.")).toBeTruthy();
    expect(screen.queryByText("How should your money read?")).toBeNull();
  });
});

describe("Account setup on Android", () => {
  beforeEach(() => {
    mockEngine.supported = true;
    jest.replaceProperty(Platform, "OS", "android");
  });
  afterEach(() => jest.restoreAllMocks());

  async function startTracking() {
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
  }

  it("offers the optional step with Android's own steps", async () => {
    await toTracking();
    expect(screen.getByText("Turn on notification access")).toBeTruthy();
    expect(screen.queryByText("Add the OneLedger shortcut")).toBeNull();
    expect(screen.getByRole("button", { name: "Skip for now" })).toBeTruthy();
  });

  it("opens the Android setup when there is already a MoMo account", async () => {
    await startTracking();
    await waitFor(() => expect(takeAfterSetupRoute()).toBe("/connect"));
    expect(mockHasAccount).not.toHaveBeenCalled();
  });

  it("asks for a MoMo account when there is none it can use, offering no other kind", async () => {
    mockPairable.mockResolvedValue({ ok: true, accounts: [] });
    await startTracking();
    await screen.findByText("Add your MTN MoMo account");
    expect(screen.getByRole("radio", { name: "MTN MoMo" })).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Airtel Money" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Add account and continue" }));
    await waitFor(() => expect(mockCreateAccount).toHaveBeenCalledWith({ name: "MTN MoMo (Primary)", provider: "mtn_momo", currency: "RWF" }));
    await waitFor(() => expect(takeAfterSetupRoute()).toBe("/connect"));
  });

  it("goes on to the setup, which shows the problem, when accounts can't be read", async () => {
    mockPairable.mockResolvedValue({ ok: false, message: "Couldn't load your accounts. Try again." });
    await startTracking();
    await waitFor(() => expect(takeAfterSetupRoute()).toBe("/connect"));
  });
});
