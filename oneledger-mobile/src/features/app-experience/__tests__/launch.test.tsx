import { render, waitFor } from "@testing-library/react-native";
import { NavigationChromeContext } from "@/components/shell/NavigationChromeContext";
import { markExplicitNavigation } from "@/features/native-actions/routes";
import { ExperienceLaunch, resetLaunchDecisionForTests } from "../ExperienceLaunch";
import { accountKey, resetExperienceStoreForTests } from "../store";

const mockNavigate = jest.fn();
let mockPath = "/";
jest.mock("expo-router", () => ({ router: { navigate: (p: string) => mockNavigate(p) }, usePathname: () => mockPath }));
const mockSession = { signedInAt: "2026-12-16T08:00:00Z" };
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1", last_sign_in_at: mockSession.signedInAt } } }) }));
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => void mockStore.set(k, v),
    remove: async (k: string) => void mockStore.delete(k),
  },
}));
jest.mock("@/api/supabase", () => ({ supabase: null }));

const chrome = (over: Record<string, unknown> = {}) => ({
  compact: false, home: true, onTabs: true, payOn: true, requestsOn: false, assistedOn: true, payConfig: { pay: true },
  configLoaded: true, appExperienceOn: true, keyboardHeight: 0, compactProgress: null, awayProgress: null, setCompact: () => {}, ...over,
});
const mount = (over?: Record<string, unknown>) =>
  render(<NavigationChromeContext.Provider value={chrome(over) as never}><ExperienceLaunch /></NavigationChromeContext.Provider>);

beforeEach(() => {
  mockNavigate.mockReset();
  mockStore.clear();
  mockPath = "/";
  resetLaunchDecisionForTests();
  resetExperienceStoreForTests();
});

it("opens the keypad Pay (the Pay button's screen) once on a fresh launch for an Express (Minimal) person", async () => {
  mockStore.set(accountKey("u1"), "express");
  const view = await mount();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/pay-new"));
  view.rerender(<NavigationChromeContext.Provider value={chrome() as never}><ExperienceLaunch /></NavigationChromeContext.Provider>);
  expect(mockNavigate).toHaveBeenCalledTimes(1);
});

it("opens the Pay tab instead when assisted pay is off", async () => {
  mockStore.set(accountKey("u1"), "express");
  await mount({ assistedOn: false });
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/pay"));
});

it("opens Pay again after signing in again, but not after a resume or unlock", async () => {
  mockStore.set(accountKey("u1"), "express");
  const view = await mount();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(1));
  const again = () => view.rerender(<NavigationChromeContext.Provider value={chrome() as never}><ExperienceLaunch /></NavigationChromeContext.Provider>);
  // Resumed or unlocked: the same sign-in, so no second jump.
  await again();
  await new Promise((r) => setTimeout(r, 30));
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  // Signed out and in again: a new launch.
  mockSession.signedInAt = "2026-12-16T09:00:00Z";
  await again();
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledTimes(2));
});

it("leaves a Classic person (or someone who never chose) on Home", async () => {
  await mount();
  await new Promise((r) => setTimeout(r, 30));
  expect(mockNavigate).not.toHaveBeenCalled();
});

it("falls back to Home when the feature is off or Pay is unavailable", async () => {
  mockStore.set(accountKey("u1"), "express");
  await mount({ appExperienceOn: false });
  await new Promise((r) => setTimeout(r, 30));
  resetLaunchDecisionForTests();
  await mount({ payOn: false, payConfig: null });
  await new Promise((r) => setTimeout(r, 30));
  expect(mockNavigate).not.toHaveBeenCalled();
});

it("never overrides a screen the person is already on (notification, resume)", async () => {
  mockStore.set(accountKey("u1"), "express");
  mockPath = "/transaction/11111111-1111-1111-1111-111111111111";
  await mount();
  await new Promise((r) => setTimeout(r, 30));
  expect(mockNavigate).not.toHaveBeenCalled();
});

it("never overrides an explicit link or shortcut", async () => {
  mockStore.set(accountKey("u1"), "express");
  markExplicitNavigation();
  await mount();
  await new Promise((r) => setTimeout(r, 30));
  expect(mockNavigate).not.toHaveBeenCalled();
});
