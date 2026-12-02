import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import Setup from "@/app/setup";
import { takeAfterSetupRoute } from "@/features/onboarding/after-setup";

const mockRefresh = jest.fn();
const calls: string[] = [];
const ok = (name: string) => jest.fn(async (..._a: unknown[]) => { calls.push(name); return { ok: true as const }; });
const mockProfile = ok("profile");
const mockPrefs = ok("preferences");
const mockIntent = ok("intent");
const mockComplete = ok("complete");

jest.mock("@/features/onboarding/service", () => ({
  saveProfile: (x: unknown) => mockProfile(x),
  savePreferences: (x: unknown) => mockPrefs(x),
  saveIntent: (x: unknown) => mockIntent(x),
  completeSetup: () => mockComplete(),
}));
jest.mock("@/features/onboarding/SetupGate", () => ({
  useSetupGate: () => ({ state: { step: "profile", firstName: "", lastName: "", countryCode: "RW", currency: null, timezone: null, locale: null }, refresh: () => mockRefresh() }),
}));

beforeEach(() => { calls.length = 0; [mockProfile, mockPrefs, mockIntent, mockComplete, mockRefresh].forEach((m) => m.mockClear()); takeAfterSetupRoute(); });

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

  it("opens the tracking setup after finishing when asked", async () => {
    await toTracking();
    await fireEvent.press(screen.getByRole("button", { name: "Set up Automatic Tracking" }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
    expect(takeAfterSetupRoute()).toBe("/shortcuts");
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
