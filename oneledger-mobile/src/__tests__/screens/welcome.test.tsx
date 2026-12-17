import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react-native";

import Welcome from "@/app/welcome";
import { takePendingSignUp } from "@/features/welcome/pending-sign-up";
import { WelcomeContext } from "@/features/welcome/WelcomeContext";
import { useWelcomeSeen } from "@/features/welcome/welcome-seen";

const mockOpenUrl = jest.fn();
const mockGet = jest.fn();
const mockSet = jest.fn();
const mockConfig = { apiBaseUrl: "https://app.example.test" };

jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpenUrl(url) }));
jest.mock("@/lib/config", () => ({ config: { get apiBaseUrl() { return mockConfig.apiBaseUrl; } } }));
jest.mock("@/lib/device-store", () => ({
  deviceStore: { get: (key: string) => mockGet(key), set: (key: string, value: string) => mockSet(key, value) },
}));

beforeEach(() => {
  [mockOpenUrl, mockGet, mockSet].forEach((m) => m.mockReset());
  mockConfig.apiBaseUrl = "https://app.example.test";
});

const open = async () => {
  const done = jest.fn();
  await render(<WelcomeContext.Provider value={done}><Welcome /></WelcomeContext.Provider>);
  return done;
};
const button = (name: string) => screen.getByRole("button", { name });

describe("Welcome pages", () => {
  it("steps through three pages to the two ways in", async () => {
    await open();
    expect(screen.getByText("All your money, one clear ledger")).toBeTruthy();
    expect(screen.queryByText("Less typing for MoMo")).toBeNull();
    await fireEvent.press(button("Next"));
    expect(screen.getByText("Less typing for MoMo")).toBeTruthy();
    await fireEvent.press(button("Next"));
    expect(screen.getByText("Know where you stand")).toBeTruthy();
    expect(button("I already have an account")).toBeTruthy();
    expect(screen.queryByText("Skip")).toBeNull();
  });

  it("can be skipped to sign-in", async () => {
    const done = await open();
    await fireEvent.press(button("Skip"));
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("creates the account in the app, not on the web", async () => {
    const done = await open();
    await fireEvent.press(button("Next"));
    await fireEvent.press(button("Next"));
    await fireEvent.press(button("Create account"));
    expect(done).toHaveBeenCalled();
    expect(mockOpenUrl).not.toHaveBeenCalled();
    expect(takePendingSignUp()).toBe(true);
    expect(takePendingSignUp()).toBe(false);
  });

  it("offers account creation even without a website configured", async () => {
    mockConfig.apiBaseUrl = "";
    await open();
    await fireEvent.press(button("Next"));
    await fireEvent.press(button("Next"));
    expect(button("Create account")).toBeTruthy();
    expect(button("I already have an account")).toBeTruthy();
  });
});

describe("welcome shown once per phone", () => {
  it("is unseen on a new phone and stays seen once marked", async () => {
    mockGet.mockResolvedValue(null);
    mockSet.mockResolvedValue(undefined);
    const { result } = await renderHook(() => useWelcomeSeen());
    await waitFor(() => expect(result.current.seen).toBe(false));
    await act(async () => result.current.markSeen());
    expect(result.current.seen).toBe(true);
    expect(mockSet).toHaveBeenCalledWith("welcome.seen", "1");
  });

  it("never blocks sign-in when the phone's store can't be read", async () => {
    mockGet.mockRejectedValue(new Error("locked"));
    const { result } = await renderHook(() => useWelcomeSeen());
    await waitFor(() => expect(result.current.seen).toBe(true));
  });
});
