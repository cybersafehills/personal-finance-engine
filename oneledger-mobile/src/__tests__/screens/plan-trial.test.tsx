import { useEffect } from "react";
import { BackHandler, Dimensions } from "react-native";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { connectFakeStore } from "@/test/fake-store";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
let mockKind = "personal";
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: mockKind }, spaces: [] }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id), loadCredits: async () => null }));

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const setWindow = (window: typeof IPHONE) => Dimensions.set({ window, screen: window });
const original = Dimensions.get("window");
afterAll(() => Dimensions.set({ window: original, screen: original }));

/** The page opens on Personal; these tests are about Personal Plus. */
const renderPlus = async (page = <PlanAndBilling />) => {
  await render(page);
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
};

let store: ReturnType<typeof connectFakeStore>;
beforeEach(() => {
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE);
  store = connectFakeStore({ trialDays: 7 }); mockKind = "personal";
  mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
});

const openTimeline = async () => fireEvent.press(await screen.findByRole("button", { name: "Try Personal Plus for free" }));
const start = async () => fireEvent.press(screen.getByRole("button", { name: "Start my 7-day free trial" }));

describe("Free trial screens", () => {
  it("offer no trial when the App Store says this person has had one", async () => {
    connectFakeStore({ trialDays: null });
    await renderPlus();
    expect(screen.getByRole("button", { name: "Continue with Personal Plus" })).toBeTruthy();
    expect(screen.getByText("$39.99 per year. Renews until you cancel.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Try Personal Plus for free" })).toBeNull();
  });

  it("offer the trial with the price, then show the timeline and go back", async () => {
    await renderPlus();
    await fireEvent.press(await screen.findByRole("radio", { name: "Yearly, $39.99 per year, 7 days free" }));
    expect(screen.getByText("7 days free, then $39.99 per year. Renews until you cancel.")).toBeTruthy();
    await openTimeline();
    expect(screen.getByRole("header", { name: "How your free trial works" })).toBeTruthy();
    expect(screen.getByText(/First payment of \$39.99, then every year/)).toBeTruthy();
    expect(screen.getByText(/cancel in your App Store subscriptions at least 24 hours before/)).toBeTruthy();
    // No reminder is sent, so none is promised.
    expect(screen.queryByText(/remind/i)).toBeNull();
    for (const name of ["Terms of Use", "Privacy notice"]) expect(screen.getByRole("link", { name })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plan choice" }));
    expect(screen.getByRole("button", { name: "Try Personal Plus for free" })).toBeTruthy();
    expect(store.purchase).not.toHaveBeenCalled();
  });

  it("leave Android's back button to the Terms while they are open over the timeline", async () => {
    const pressed: (() => unknown)[] = [];
    const listen = jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, handler) => {
      const press = () => handler({} as Parameters<typeof handler>[0]);
      pressed.push(press);
      return { remove: () => { pressed.splice(pressed.indexOf(press), 1); } };
    });
    let leave: (() => void) | void = undefined;
    const focus = jest.spyOn(jest.requireActual("@/test/router-mock"), "useFocusEffect").mockImplementation((...args: unknown[]) => {
      const effect = args[0] as () => void | (() => void);
      useEffect(() => { leave = effect(); return () => { leave?.(); leave = undefined; }; }, [effect]);
    });
    try {
      await renderPlus();
      await openTimeline();
      await fireEvent.press(screen.getByRole("link", { name: "Terms of Use" }));
      expect(router.push).toHaveBeenLastCalledWith("/terms-of-use");
      expect(pressed).toHaveLength(1);
      await act(async () => { expect(pressed[0]()).toBe(true); });
      expect(screen.getByRole("button", { name: "Try Personal Plus for free" })).toBeTruthy();
      // Another page in front: this one no longer listens.
      (leave as (() => void) | undefined)?.(); leave = undefined;
      expect(pressed).toHaveLength(0);
    } finally { listen.mockRestore(); focus.mockRestore(); }
  });

  it("allow a retry after a failed start and confirm only a successful one", async () => {
    store.purchase.mockRejectedValueOnce(new Error("offline"));
    store.purchase.mockResolvedValueOnce({ status: "confirmed", trialEndsAt: "2026-12-16T08:00:00Z" });
    await renderPlus();
    await openTimeline();
    await start();
    expect(await screen.findByText(/Couldn't complete that/)).toBeTruthy();
    expect(screen.queryByText(/trial has started/)).toBeNull();
    await start();
    expect(await screen.findByRole("header", { name: "Your Personal Plus trial has started" })).toBeTruthy();
    expect(screen.getByText("Free until 16 December. Then $39.99 every year until you cancel.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Explore OneLedger" }));
    expect(router.navigate).toHaveBeenCalledWith("/");
  });

  it("never call a paid plan a trial", async () => {
    store.purchase.mockResolvedValueOnce({ status: "confirmed", trialEndsAt: null });
    await renderPlus();
    await openTimeline();
    await start();
    expect(await screen.findByText(/You're on OneLedger Personal Plus/)).toBeTruthy();
    expect(screen.queryByText(/trial has started/)).toBeNull();
  });

  it.each([
    ["a small phone", { width: 375, height: 667, scale: 2, fontScale: 1 }],
    ["large text", { width: 390, height: 844, scale: 3, fontScale: 2 }],
  ])("keep the start button outside the scrolling area on %s", async (_name, window) => {
    setWindow(window);
    await renderPlus();
    await openTimeline();
    expect(screen.getByTestId("trial-timeline")).not.toContainElement(screen.getByRole("button", { name: "Start my 7-day free trial" }));
  });

  it("offer Business the trial too, in an organization Space", async () => {
    mockKind = "organization";
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Try Business for free" })).toBeTruthy();
  });
});
