import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Setup from "@/app/setup";
import { FIRST_BALANCE_ROUTE, takeAfterSetupRoute } from "@/features/onboarding/after-setup";
import { Platform } from "react-native";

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
const mockSaved = { step: "profile", firstName: "", lastName: "", countryCode: "RW", currency: null, timezone: null, locale: null, intent: null as string | null };
// The earlier screens, which a build gets only with the journey turned off.
jest.mock("@/features/journey/enabled", () => ({ journeyFlow: () => false }));
jest.mock("@/features/capture/capture", () => ({ captureSupported: true }));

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
const mockSignOut = jest.fn();
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ signOut: () => mockSignOut() }) }));
jest.mock("@/features/onboarding/SetupGate", () => ({
  useSetupGate: () => ({ loading: mockLoading, state: mockSaved, refresh: () => mockRefresh() }),
}));

beforeEach(() => {
  calls.length = 0;
  [mockProfile, mockPrefs, mockIntent, mockComplete, mockRefresh, mockHasAccount, mockCreateAccount].forEach((m) => m.mockClear());
  mockHasAccount.mockResolvedValue(true);
  mockSignOut.mockReset();
  mockLoading = false;
  mockSaved.step = "profile";
  mockSaved.intent = null;
  takeAfterSetupRoute();
});

async function toTracking() {
  await render(<Setup />);
  await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("Which time zone are you in?");
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("How will you use OneLedger?");
  await fireEvent.press(screen.getByRole("radio", { name: /Household/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
  await screen.findByText("Track your mobile money automatically");
}

describe("Account setup in the app", () => {
  it("resumes intent after preferences, then tracking after the intent is saved", async () => {
    mockSaved.step = "setup";
    const view = await render(<Setup />);
    expect(screen.getByText("How will you use OneLedger?")).toBeTruthy();
    expect(screen.queryByText("What should we call you?")).toBeNull();
    await view.unmount();
    mockSaved.intent = "business";
    await render(<Setup />);
    expect(screen.getByText("Track your mobile money automatically")).toBeTruthy();
    expect(mockProfile).not.toHaveBeenCalled();
  });

  it("offers native Android tracking and routes to its connection flow", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    try {
      mockSaved.step = "setup";
      mockSaved.intent = "personal";
      await render(<Setup />);
      expect(screen.getByText("Allow notification access")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
      await waitFor(() => expect(mockComplete).toHaveBeenCalled());
      expect(takeAfterSetupRoute()).toBe("/connect");
    } finally { jest.restoreAllMocks(); }
  });

  it("does not finish or assume there is an account when the account check fails", async () => {
    mockHasAccount.mockResolvedValue(null);
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    expect(await screen.findByText("Couldn't check your accounts. Please try again.")).toBeTruthy();
    expect(mockComplete).not.toHaveBeenCalled();
    expect(mockCreateAccount).not.toHaveBeenCalled();
  });

  it("retries completion without creating a second account after the first was saved", async () => {
    mockHasAccount.mockResolvedValue(false);
    mockComplete.mockImplementationOnce(async () => ({ ok: false, message: "Couldn't finish setup." }) as never);
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Add account and continue" }));
    expect(await screen.findByText("Couldn't finish setup.")).toBeTruthy();
    expect(screen.getByText("Your account is saved. Continue to finish setup.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Continue to tracking" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(2));
    expect(mockCreateAccount).toHaveBeenCalledTimes(1);
    expect(takeAfterSetupRoute()).toBe("/shortcuts");
  });

  it("recovers from a thrown save failure and re-enables Continue", async () => {
    mockProfile.mockRejectedValueOnce(new Error("network unavailable"));
    await render(<Setup />);
    await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Couldn't save this step. Please try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("Which time zone are you in?")).toBeTruthy();
  });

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

  it("lets the person skip Automatic Tracking, and finishes on the balance question", async () => {
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(takeAfterSetupRoute()).toBe(FIRST_BALANCE_ROUTE);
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
    expect(screen.queryByRole("radio", { name: "Airtel Money" })).toBeNull();
    expect(screen.getByLabelText("Account name").props.value).toBe("MTN MoMo (Primary)");
    await fireEvent.press(screen.getByRole("button", { name: "Add account and continue" }));
    await waitFor(() => expect(mockCreateAccount).toHaveBeenCalledWith({ name: "MTN MoMo (Primary)", provider: "mtn_momo", currency: "RWF" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(takeAfterSetupRoute()).toBe("/shortcuts");
  });

  it("lets the person skip at the account step too, and finishes on the balance question", async () => {
    mockHasAccount.mockResolvedValue(false);
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await screen.findByText("Which account are your messages for?");
    await fireEvent.press(screen.getByRole("button", { name: "Skip for now" }));
    await waitFor(() => expect(mockComplete).toHaveBeenCalledTimes(1));
    expect(mockCreateAccount).not.toHaveBeenCalled();
    expect(takeAfterSetupRoute()).toBe(FIRST_BALANCE_ROUTE);
  });

  it("marks the chosen language so the choice is clear", async () => {
    await render(<Setup />);
    await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
    expect(screen.getByRole("radio", { name: "Français" }).props.accessibilityState).toMatchObject({ selected: true });
  });

  it("never asks for a country or a currency: it saves Rwanda and RWF, whatever was there", async () => {
    Object.assign(mockSaved, { countryCode: "KE", currency: "KES" });
    try {
      await render(<Setup />);
      expect(screen.queryByText("Country")).toBeNull();
      expect(screen.queryByRole("radio", { name: "Rwanda" })).toBeNull();
      await fireEvent.changeText(screen.getByLabelText("First name"), "Cielo");
      await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
      await screen.findByText("Which time zone are you in?");
      expect(screen.queryByText("Currency")).toBeNull();
      expect(screen.queryByRole("radio", { name: "RWF" })).toBeNull();
      await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
      await waitFor(() => expect(mockPrefs).toHaveBeenCalledWith({ currency: "RWF", timezone: "Africa/Kigali", locale: "en" }));
      expect(mockProfile).toHaveBeenCalledWith({ firstName: "Cielo", lastName: "", countryCode: "RW", locale: "en" });
    } finally {
      Object.assign(mockSaved, { countryCode: "RW", currency: null });
    }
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
    expect(screen.queryByText("Which time zone are you in?")).toBeNull();
  });
});

describe("Setup is never a dead end", () => {
  it("offers sign out on the first question, so a wrong account can be left", async () => {
    await render(<Setup />);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });

  it("offers sign out while the spinner is up, in case the connection stalls", async () => {
    mockLoading = true;
    await render(<Setup />);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOut).toHaveBeenCalledTimes(1);
  });
});
