import { Dimensions } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Stack } from "expo-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { resetRouterMock, router } from "@/test/router-mock";
import { connectFakeStore } from "@/test/fake-store";
import { lightColors } from "@/theme/colors";

// A connected store with its own prices; plans-hidden.test.tsx covers having none.
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: "personal" } }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));
const mockOpen = jest.fn();
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpen(url) }));

// Jest's default window reports doubled text size; most tests want an ordinary iPhone.
const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
const setWindow = (window: typeof IPHONE) => Dimensions.set({ window, screen: window });
const original = Dimensions.get("window");
afterAll(() => Dimensions.set({ window: original, screen: original }));

let store: ReturnType<typeof connectFakeStore>;
beforeEach(() => {
  store = connectFakeStore();
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE); mockOpen.mockResolvedValue(undefined);
  mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
});

describe("Native plan paywall", () => {
  it("shows the store's prices and says what is bought before anything is charged", async () => {
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith("s1"));
    for (const plan of ["Personal", "Business"]) expect(screen.getByRole("button", { name: `Show ${plan}` })).toBeTruthy();
    // VIP is retired from sale.
    expect(screen.queryByRole("button", { name: "Show VIP" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Personal" }));
    expect(screen.getByText("$2.69 / month")).toBeTruthy();
    expect(screen.getByText("Payment is charged to your Apple Account when you confirm.")).toBeTruthy();
    expect(screen.getByText(/renews by itself every month unless you cancel at least 24 hours before/)).toBeTruthy();
    expect(screen.getByText(/Settings > your name > Subscriptions/)).toBeTruthy();
    expect(store.purchase).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(screen.getByText("Existing access")).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
    expect(screen.queryByText(/RWF/)).toBeNull();
  });

  it("updates totals for every plan and shows no availability labels", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
    expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("radio", { name: "Monthly, $9.99 per month" })).toBeTruthy();
    expect(screen.queryByText("Limited rollout")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Compare all plan features" }));
    expect(screen.getByText("Business management")).toBeTruthy();
    for (const label of ["Available", "Limited rollout", "Planned"]) expect(screen.queryByText(label)).toBeNull();
  });

  it("shows an existing legacy tier and trial truthfully, separate from commercial plan selection", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: "2026-12-10T08:00:00Z", onTrial: true });
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(await screen.findByText("Personal · Trial")).toBeTruthy();
    expect(screen.getByText(/Trial ends 10 December 2026/)).toBeTruthy();
  });

  it("shows a legacy VIP subscriber their plan, though VIP is no longer offered", async () => {
    mockLoad.mockResolvedValue({ plan: "household", storedPlan: "household", granted: null, trialEndsAt: null, onTrial: false });
    await render(<PlanAndBilling />);
    expect(screen.queryByRole("button", { name: "Show VIP" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(await screen.findByText("VIP")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manage or cancel subscription" })).toBeTruthy();
  });

  it("does not invent a current plan on failure, and lets the user retry", async () => {
    mockLoad.mockRejectedValueOnce(new Error("Plan unavailable"));
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Existing access")).toBeTruthy();
  });

  it("can be dismissed and opens the Terms and the privacy notice", async () => {
    await render(<PlanAndBilling />);
    // The web price list has other prices and another way to pay, so it is never linked here.
    expect(screen.queryByRole("link", { name: "Billing details" })).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: "Privacy notice" }));
    expect(mockOpen.mock.calls.at(-1)?.[0]).toMatch(/\/legal\/privacy$/);
    await fireEvent.press(screen.getByRole("link", { name: "Terms of Use" }));
    expect(mockOpen.mock.calls.at(-1)?.[0]).toMatch(/\/legal\/terms$/);
    await fireEvent.press(screen.getByRole("button", { name: "Close plans" }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

  it("keeps the selected card, billing amount and continuation summary synchronized", async () => {
    await render(<PlanAndBilling />);
    expect(screen.getByRole("header", { name: "OneLedger Personal" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("header", { name: "OneLedger Business" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monthly, $9.99 per month" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Business" }));
    expect(screen.getByText("$9.99 / month")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
    expect(screen.getByRole("header", { name: "OneLedger Personal" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeChecked();
  });

it("pins the price choices and continuation outside the scroller without native status-bar overrides", async () => {
  const stack = jest.spyOn(Stack, "Screen");
  try {
    await render(<PlanAndBilling />);
    const scroll = screen.getByTestId("paywall-details-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).queryByRole("button", { name: "Continue with Personal" })).toBeNull();
    expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with Personal" })).toBeTruthy();
    const bar = within(screen.getByTestId("paywall-action-bar"));
    expect(bar.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeTruthy();
    expect(bar.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarStyle");
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarHidden");
  } finally { stack.mockRestore(); }
});

it("tints the page with the selected plan's colour", async () => {
  await render(<PlanAndBilling />);
  const room = () => screen.getByTestId("paywall-room");
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planPersonalRoom });
  await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planBusinessRoom });
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planPersonalRoom });
});

it.each([
  ["large text", { ...IPHONE, fontScale: 2 }],
  ["a very short window", { ...IPHONE, width: 844, height: 390 }],
])("scrolls the price cards with %s so only the button and notice stay pinned", async (_case, window) => {
  setWindow(window);
  await render(<PlanAndBilling />);
  const scroll = within(screen.getByTestId("paywall-details-scroll"));
  expect(scroll.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeTruthy();
  expect(scroll.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
  expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with Personal" })).toBeTruthy();
});

it("sizes the mascot box from the space left between the notch and the home bar", async () => {
  await render(<SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}><PlanAndBilling /></SafeAreaInsetsContext.Provider>);
  // (844 - 59 - 34) * 0.19: the four benefits need the rest.
  expect(screen.getByTestId("paywall-card-personal")).toHaveStyle({ width: 143, height: 143 });
});

it("gives the mascot box more room on a taller phone, up to its full share", async () => {
  setWindow({ ...IPHONE, width: 440, height: 956 });
  await render(<SafeAreaInsetsContext.Provider value={{ top: 62, bottom: 34, left: 0, right: 0 }}><PlanAndBilling /></SafeAreaInsetsContext.Provider>);
  // (956 - 62 - 34) * 0.26
  expect(screen.getByTestId("paywall-card-personal")).toHaveStyle({ width: 224, height: 224 });
});

it("offers monthly and yearly billing, never weekly, on every plan for sale", async () => {
  await render(<PlanAndBilling />);
  expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Yearly, $26.99 per year" })).not.toBeChecked();
  expect(screen.queryByRole("radio", { name: /^Weekly/ })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
  expect(screen.queryByRole("radio", { name: /^Weekly/ })).toBeNull();
  expect(screen.getByRole("radio", { name: "Monthly, $9.99 per month" })).toBeChecked();
  expect(screen.getByRole("radio", { name: /^Yearly, \$[\d.]+ per year$/ })).toBeTruthy();
});

const subscribe = async () => {
  await fireEvent.press(screen.getByRole("button", { name: "Continue with Personal" }));
  await fireEvent.press(screen.getByRole("button", { name: "Subscribe to Personal" }));
};

it.each([
  ["confirmed", { status: "confirmed", trialEndsAt: null }, /You're on OneLedger Personal/],
  ["waiting for approval", { status: "pending" }, /Waiting for approval.*Nothing is charged before that/],
  ["a change at the next renewal", { status: "scheduled" }, /stays until it renews, then changes to Personal/],
  ["paid but not confirmed yet", { status: "processing", message: "Your payment went through." }, /Your payment went through/],
  ["refused", { status: "failed", message: "Only the owner of this Space can subscribe for it." }, /Only the owner/],
] as const)("tells the person when a purchase is %s", async (_name, result, text) => {
  store.purchase.mockResolvedValue(result);
  await render(<PlanAndBilling />);
  await subscribe();
  expect(await screen.findByText(text)).toBeTruthy();
  expect(store.purchase).toHaveBeenCalledWith({ plan: "personal", interval: "monthly" }, "s1");
});

it("says nothing and changes nothing when Apple's sheet is cancelled", async () => {
  store.purchase.mockResolvedValue({ status: "cancelled" });
  await render(<PlanAndBilling />);
  await subscribe();
  await waitFor(() => expect(store.purchase).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: "Subscribe to Personal" })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("always offers Restore Purchases and a way to cancel", async () => {
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("button", { name: "Restore purchases" }));
  expect(await screen.findByText("We found no active subscription for this Apple Account.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
  await fireEvent.press(screen.getByRole("button", { name: "Manage or cancel subscription" }));
  expect(store.manage).toHaveBeenCalled();
});

it("shows no price and no working button for a product the App Store did not return", async () => {
  connectFakeStore({ missing: ["personal_monthly"] });
  await render(<PlanAndBilling />);
  expect(screen.getByRole("radio", { name: "Monthly, not available right now" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue with Personal" })).toBeDisabled();
  expect(screen.queryByText(/RWF/)).toBeNull();
});
