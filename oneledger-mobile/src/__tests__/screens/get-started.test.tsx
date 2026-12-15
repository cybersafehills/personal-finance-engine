import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import GetStarted from "@/app/get-started";

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
const mockStore = new Map<string, string>();

// The screens as they are once billing is connected; plans-hidden.test.tsx covers today.
// The earlier screens, which a build gets only with the journey turned off.
jest.mock("@/features/journey/enabled", () => ({ journeyFlow: () => false }));
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
jest.mock("expo-router", () => ({ router: { push: (p: string) => mockPush(p), replace: (p: unknown) => mockReplace(p), back: () => mockBack() }, useLocalSearchParams: () => ({ plan: "vip", interval: "yearly", utm_source: "ig" }) }));
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => { mockStore.set(k, v); },
    remove: async (k: string) => { mockStore.delete(k); },
  },
}));

beforeEach(() => { mockStore.clear(); mockPush.mockReset(); mockReplace.mockReset(); mockBack.mockReset(); });

describe("Get started", () => {
  it("needs an intent, saves answers on the phone only, and ends at sign-up with a no-charge summary", async () => {
    await render(<GetStarted />);
    await waitFor(() => expect(screen.getByText("What brings you to OneLedger?")).toBeTruthy());
    expect(screen.getByRole("checkbox", { name: "Help improve onboarding by sharing product usage" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Continue" }).props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(screen.getByRole("radio", { name: "Manage household finances" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    // challenges, goals, habits, providers are skippable
    for (const title of ["What is hardest to manage about your money?", "What would you like to achieve?", "How do you manage your money today?", "Which accounts do you use?"]) {
      await waitFor(() => expect(screen.getByText(title)).toBeTruthy());
      await fireEvent.press(screen.getByRole("button", { name: "Skip" }));
    }
    await waitFor(() => expect(screen.getByText("Your OneLedger, at a glance")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() => expect(screen.getByText("Your setup summary")).toBeTruthy());
    // The marketing link chose VIP yearly; it is kept, not replaced.
    expect(screen.getByText(/RWF 72,000 per year/)).toBeTruthy();
    expect(screen.getByText(/nothing is charged/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Create my account" }));
    expect(mockPush).toHaveBeenCalledWith("/sign-up");
    const stored = JSON.parse(mockStore.get("growth.onboarding.draft")!);
    expect(stored.answers.intent).toBe("household");
    expect(stored.attribution.source).toBe("ig");
    expect(JSON.stringify(stored)).not.toMatch(/password|token|@/);
  });
});


it("resumes interrupted account creation at native signup instead of an empty auth stage", async () => {
  mockStore.set("growth.onboarding.draft", JSON.stringify({ v: 1, step: "account", answers: { intent: "household" }, selection: null, attribution: {}, updatedAt: Date.now() }));
  await render(<GetStarted />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/sign-up"));
});
it("resumes an actual pending verification session at email verification", async () => {
  mockStore.set("growth.onboarding.draft", JSON.stringify({ v: 1, step: "account", answers: { intent: "household" }, selection: null, attribution: {}, updatedAt: Date.now() }));
  mockStore.set("ol.pending-signup.v1", JSON.stringify({email:"test@example.test",at:Date.now()-1000}));
  await render(<GetStarted />);
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith({pathname:"/verify-email",params:{email:"test@example.test"}}));
});
it("Back from the first question leaves the questionnaire without placeholder stages", async () => {
  await render(<GetStarted />);
  await waitFor(() => expect(screen.getByRole("button", { name:"Back" })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name:"Back" }));
  expect(mockBack).toHaveBeenCalled();
  expect(screen.queryByText("What OneLedger helps you do")).toBeNull();
});
