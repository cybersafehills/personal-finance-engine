import { Dimensions } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Stack } from "expo-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { resetRouterMock, router } from "@/test/router-mock";
import { lightColors } from "@/theme/colors";

// The screens as they are once billing is connected; plans-hidden.test.tsx covers today.
jest.mock("@/features/plan/visibility", () => ({ plansVisible: () => true }));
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

beforeEach(() => {
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE); mockOpen.mockResolvedValue(undefined);
  mockLoad.mockResolvedValue({ plan: "free", trialEndsAt: null, onTrial: false });
});

describe("Native plan paywall", () => {
  it("compares published prices and previews a selection without charging or changing current access", async () => {
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith("s1"));
    for (const plan of ["Personal", "VIP", "Business"]) expect(screen.getByRole("button", { name: `Show ${plan}` })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monthly, RWF 6,000 per month" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, RWF 72,000 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue with VIP" }));
    expect(screen.getByText("RWF 72,000 / year")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Payments coming soon" })).toBeDisabled();
    expect(screen.getByText(/Your current plan stays unchanged/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(screen.getByText("Existing access")).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
    // Restore Purchases and the Terms of Use are always on the plans screen (Guideline 3.1.2).
    expect(screen.getByRole("button", { name: "Restore purchases" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("link", { name: "Terms of Use" }));
    expect(mockOpen).toHaveBeenCalledWith("https://www.apple.com/legal/internet-services/itunes/dev/stdeula/");
  });

  it("updates totals for every plan and shows no availability labels", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
    expect(screen.getByRole("radio", { name: "Monthly, RWF 4,000 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 48,000 per year" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("radio", { name: "Monthly, RWF 15,000 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 180,000 per year" })).toBeTruthy();
    expect(screen.queryByText("Limited rollout")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Compare all plan features" }));
    expect(screen.getByText("Business management")).toBeTruthy();
    for (const label of ["Available", "Limited rollout", "Planned"]) expect(screen.queryByText(label)).toBeNull();
  });

  it("shows an existing legacy tier and trial truthfully, separate from commercial plan selection", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", trialEndsAt: "2026-12-10T08:00:00Z", onTrial: true });
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(await screen.findByText("Personal · Trial")).toBeTruthy();
    expect(screen.getByText(/Trial ends 10 December 2026/)).toBeTruthy();
  });

  it("does not invent a current plan on failure, and lets the user retry", async () => {
    mockLoad.mockRejectedValueOnce(new Error("Plan unavailable"));
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Existing access")).toBeTruthy();
  });

  it("can be dismissed and uses real published billing/privacy destinations", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("link", { name: "Billing details" }));
    expect(mockOpen).toHaveBeenLastCalledWith("https://www.oneledger.me/pricing#pricing-questions");
    await fireEvent.press(screen.getByRole("link", { name: "Privacy notice" }));
    expect(mockOpen.mock.calls.at(-1)?.[0]).toMatch(/\/legal\/privacy$/);
    await fireEvent.press(screen.getByRole("button", { name: "Close plans" }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

  it("keeps the selected card, billing amount and continuation summary synchronized", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, RWF 72,000 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("header", { name: "OneLedger Business" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 180,000 per year" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Business" }));
    expect(screen.getByText("RWF 180,000 / year")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "Show VIP" }));
    expect(screen.getByRole("header", { name: "OneLedger VIP" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 72,000 per year" })).toBeChecked();
  });

it("pins the price choices and continuation outside the scroller without native status-bar overrides", async () => {
  const stack = jest.spyOn(Stack, "Screen");
  try {
    await render(<PlanAndBilling />);
    const scroll = screen.getByTestId("paywall-details-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).queryByRole("button", { name: "Continue with VIP" })).toBeNull();
    expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with VIP" })).toBeTruthy();
    const bar = within(screen.getByTestId("paywall-action-bar"));
    expect(bar.getByRole("radio", { name: "Monthly, RWF 6,000 per month" })).toBeTruthy();
    expect(bar.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarStyle");
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarHidden");
  } finally { stack.mockRestore(); }
});

it("tints the page with the selected plan's colour", async () => {
  await render(<PlanAndBilling />);
  const room = () => screen.getByTestId("paywall-room");
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planVipRoom });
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
  expect(scroll.getByRole("radio", { name: "Monthly, RWF 6,000 per month" })).toBeTruthy();
  expect(scroll.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
  expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with VIP" })).toBeTruthy();
});

it("sizes the mascot box from the space left between the notch and the home bar", async () => {
  await render(<SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}><PlanAndBilling /></SafeAreaInsetsContext.Provider>);
  // (844 - 59 - 34) * 0.26
  expect(screen.getByTestId("paywall-card-vip")).toHaveStyle({ width: 195, height: 195 });
});

it("offers weekly billing on Personal and VIP, with monthly selected first", async () => {
  await render(<PlanAndBilling />);
  expect(screen.getByRole("radio", { name: "Monthly, RWF 6,000 per month" })).toBeChecked();
  await fireEvent.press(screen.getByRole("radio", { name: "Weekly, RWF 1,500 per week" }));
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(screen.getByRole("radio", { name: "Weekly, RWF 1,000 per week" })).toBeChecked();
  await fireEvent.press(screen.getByRole("button", { name: "Continue with Personal" }));
  expect(screen.getByText("RWF 1,000 / week")).toBeTruthy();
});

it("does not sell Business weekly, and moves a weekly choice to monthly", async () => {
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("radio", { name: "Weekly, RWF 1,500 per week" }));
  await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
  expect(screen.queryByRole("radio", { name: /^Weekly/ })).toBeNull();
  expect(screen.getByRole("radio", { name: "Monthly, RWF 15,000 per month" })).toBeChecked();
  await fireEvent.press(screen.getByRole("button", { name: "Show VIP" }));
  expect(screen.getByRole("radio", { name: "Monthly, RWF 6,000 per month" })).toBeChecked();
});
