import { Dimensions } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { connectFakeStore } from "@/test/fake-store";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: "personal" } }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const setWindow = (window: typeof IPHONE) => Dimensions.set({ window, screen: window });
const original = Dimensions.get("window");
afterAll(() => Dimensions.set({ window: original, screen: original }));

let store: ReturnType<typeof connectFakeStore>;
beforeEach(() => {
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE);
  store = connectFakeStore({ trialDays: 7 });
  mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
});

const openTimeline = async () => fireEvent.press(await screen.findByRole("button", { name: "Try Personal for free" }));
const start = async () => fireEvent.press(screen.getByRole("button", { name: "Start my 7-day free trial" }));

describe("Free trial screens", () => {
  it("offer no trial when the App Store says this person has had one", async () => {
    connectFakeStore({ trialDays: null });
    await render(<PlanAndBilling />);
    expect(screen.getByRole("button", { name: "Continue with Personal" })).toBeTruthy();
    expect(screen.getByText("$2.69 per month. Renews until you cancel.")).toBeTruthy();
    expect(screen.queryByText(/free/i)).toBeNull();
  });

  it("offer the trial with the price, then show the timeline and go back", async () => {
    await render(<PlanAndBilling />);
    expect(await screen.findByRole("radio", { name: "Monthly, $2.69 per month, 7 days free" })).toBeChecked();
    expect(screen.getByText("7 days free, then $2.69 per month. Renews until you cancel.")).toBeTruthy();
    await openTimeline();
    expect(screen.getByRole("header", { name: "How your free trial works" })).toBeTruthy();
    expect(screen.getByText(/First payment of \$2.69, then every month/)).toBeTruthy();
    expect(screen.getByText(/cancel in your App Store subscriptions at least 24 hours before/)).toBeTruthy();
    // No reminder is sent, so none is promised.
    expect(screen.queryByText(/remind/i)).toBeNull();
    for (const name of ["Terms of Use", "Privacy notice"]) expect(screen.getByRole("link", { name })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plan choice" }));
    expect(screen.getByRole("button", { name: "Try Personal for free" })).toBeTruthy();
    expect(store.purchase).not.toHaveBeenCalled();
  });

  it("allow a retry after a failed start and confirm only a successful one", async () => {
    store.purchase.mockRejectedValueOnce(new Error("offline"));
    store.purchase.mockResolvedValueOnce({ status: "confirmed", trialEndsAt: "2026-12-16T08:00:00Z" });
    await render(<PlanAndBilling />);
    await openTimeline();
    await start();
    expect(await screen.findByText(/Couldn't complete that/)).toBeTruthy();
    expect(screen.queryByText(/trial has started/)).toBeNull();
    await start();
    expect(await screen.findByRole("header", { name: "Your Personal trial has started" })).toBeTruthy();
    expect(screen.getByText("Free until 16 December. Then $2.69 every month until you cancel.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Explore OneLedger" }));
    expect(router.navigate).toHaveBeenCalledWith("/");
  });

  it("never call a paid plan a trial", async () => {
    store.purchase.mockResolvedValueOnce({ status: "confirmed", trialEndsAt: null });
    await render(<PlanAndBilling />);
    await openTimeline();
    await start();
    expect(await screen.findByText(/You're on OneLedger Personal/)).toBeTruthy();
    expect(screen.queryByText(/trial has started/)).toBeNull();
  });

  it.each([
    ["a small phone", { width: 375, height: 667, scale: 2, fontScale: 1 }],
    ["large text", { width: 390, height: 844, scale: 3, fontScale: 2 }],
  ])("keep the start button outside the scrolling area on %s", async (_name, window) => {
    setWindow(window);
    await render(<PlanAndBilling />);
    await openTimeline();
    expect(screen.getByTestId("trial-timeline")).not.toContainElement(screen.getByRole("button", { name: "Start my 7-day free trial" }));
  });

  it("offer Business the free week too", async () => {
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("button", { name: "Try Business for free" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Continue with Business" })).toBeNull();
    expect(screen.getAllByText(/7 days free/).length).toBeGreaterThan(0);
  });
});
