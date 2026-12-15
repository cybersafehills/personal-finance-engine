import { Dimensions } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { resetRouterMock, router } from "@/test/router-mock";

// The screens as they are once billing is connected; plans-hidden.test.tsx covers today.
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: "personal" } }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));
const mockSwitch = { trialPaywall: true, billingReady: true };
jest.mock("@/lib/config", () => ({ config: { apiBaseUrl: "https://www.example.test", get trialPaywall() { return mockSwitch.trialPaywall; } } }));
const mockStart = jest.fn();
jest.mock("@/features/plan/billing", () => ({
  ...jest.requireActual("@/features/plan/billing"),
  billingAvailable: () => mockSwitch.billingReady,
  startTrial: (selection: unknown) => mockStart(selection),
}));

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const setWindow = (window: typeof IPHONE) => Dimensions.set({ window, screen: window });
const original = Dimensions.get("window");
afterAll(() => Dimensions.set({ window: original, screen: original }));

const FREE = { plan: "free", trialEndsAt: null, onTrial: false };
beforeEach(() => {
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE); mockSwitch.trialPaywall = true; mockSwitch.billingReady = true;
  mockLoad.mockResolvedValue(FREE);
  mockStart.mockImplementation(selection => jest.requireActual("@/features/plan/billing").startTrial(selection));
});

const openTimeline = async () => fireEvent.press(await screen.findByRole("button", { name: "Try VIP for free" }));

describe("Free trial screens", () => {
  it("stay hidden while the switch is off", async () => {
    mockSwitch.trialPaywall = false;
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Continue with VIP" })).toBeTruthy();
    expect(screen.getByText("RWF 6,000 per month. Renews automatically until cancelled.")).toBeTruthy();
    expect(screen.queryByText(/free/i)).toBeNull();
    // Restore Purchases is never tied to the trial switch.
    expect(screen.getByRole("button", { name: "Restore purchases" })).toBeTruthy();
    expect(screen.queryByText("More room for your financial ambitions.")).toBeNull();
  });

  it("offers the trial with the price, then shows the timeline and goes back", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(await screen.findByRole("radio", { name: "Yearly, RWF 72,000 per year, 7 days free" }));
    expect(screen.getByText("7 days free, then RWF 72,000 per year. Renews automatically until cancelled.")).toBeTruthy();
    await openTimeline();
    expect(screen.getByRole("header", { name: "How your free trial works" })).toBeTruthy();
    expect(screen.getByText(/First payment of RWF 72,000, then every year/)).toBeTruthy();
    expect(screen.getByText(/cancel in your App Store subscriptions at least 24 hours before/)).toBeTruthy();
    expect(screen.queryByText(/Google Play/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plan choice" }));
    expect(screen.getByRole("button", { name: "Try VIP for free" })).toBeTruthy();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it("never claims a trial started while billing is not connected", async () => {
    await render(<PlanAndBilling />);
    await openTimeline();
    await fireEvent.press(screen.getByRole("button", { name: "Start my 7-day free trial" }));
    expect(await screen.findByText("Free trials aren't available yet. Nothing was started or charged.")).toBeTruthy();
    expect(screen.queryByText(/trial has started/)).toBeNull();
    expect(mockStart).toHaveBeenCalledWith({ plan: "vip", interval: "monthly" });
  });

  it("allows a retry after a failed start and confirms only a successful one", async () => {
    mockStart.mockRejectedValueOnce(new Error("offline"));
    mockStart.mockResolvedValueOnce({ ok: true, endsAt: "2026-12-16T08:00:00Z" });
    await render(<PlanAndBilling />);
    await openTimeline();
    await fireEvent.press(screen.getByRole("button", { name: "Start my 7-day free trial" }));
    expect(await screen.findByText("Couldn't start your trial. Please try again.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start my 7-day free trial" }));
    expect(await screen.findByRole("header", { name: "Your VIP trial has started" })).toBeTruthy();
    expect(screen.getByText("Free until 16 December. Then RWF 6,000 every month until you cancel.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Explore OneLedger" }));
    expect(router.navigate).toHaveBeenCalledWith("/");
  });

  it.each([
    ["a used trial", { plan: "free", trialEndsAt: "2026-01-01T00:00:00Z", onTrial: false }],
    ["a paid plan", { plan: "household", trialEndsAt: null, onTrial: false }],
  ])("offers no free trial after %s", async (_name, state) => {
    mockLoad.mockResolvedValue(state);
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Continue with VIP" })).toBeTruthy();
    expect(screen.getByText("RWF 6,000 per month. Renews automatically until cancelled.")).toBeTruthy();
    expect(screen.queryByText(/days free/)).toBeNull();
  });

  it("offers no free trial when the current plan cannot be read, and restore says it is unavailable", async () => {
    mockLoad.mockRejectedValue(new Error("offline"));
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Try VIP for free" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Restore purchases" }));
    expect(await screen.findByText("Restoring purchases isn't available yet.")).toBeTruthy();
  });

  it.each([
    ["a small phone", { width: 375, height: 667, scale: 2, fontScale: 1 }],
    ["large text", { width: 390, height: 844, scale: 3, fontScale: 2 }],
  ])("keeps both trial buttons outside the scrolling area on %s", async (_name, window) => {
    setWindow(window);
    await render(<PlanAndBilling />);
    await openTimeline();
    expect(screen.getByRole("button", { name: "Start my 7-day free trial" })).toBeTruthy();
    expect(screen.getByTestId("trial-timeline")).not.toContainElement(screen.getByRole("button", { name: "Start my 7-day free trial" }));
  });
});


it("a UI flag cannot offer any trial or renewal promise without a configured provider", async () => {
  mockSwitch.billingReady = false;
  await render(<PlanAndBilling />);
  await waitFor(() => expect(mockLoad).toHaveBeenCalled());
  expect(screen.queryByRole("button", { name: /Try .* for free/ })).toBeNull();
  expect(screen.queryByText(/Renews until/)).toBeNull();
  expect(mockStart).not.toHaveBeenCalled();
});
it("never offers Business a trial even with a simulated ready provider", async () => {
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
  expect(screen.queryByRole("button", { name: "Try Business for free" })).toBeNull();
  expect(screen.getByRole("button", { name: "Continue with Business" })).toBeTruthy();
});
