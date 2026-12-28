import { Dimensions, StyleSheet } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Stack } from "expo-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { resetRouterMock, router } from "@/test/router-mock";
import { billingChanged } from "@/features/plan/billing";
import { connectFakeStore } from "@/test/fake-store";
import { lightColors } from "@/theme/colors";
import { contrastRatio } from "@/theme/contrast";
import { LaunchPaletteScope } from "@/theme/ThemeProvider";

// A connected store with its own prices; plans-hidden.test.tsx covers having none.
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
let mockKind = "personal";
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: mockKind }, spaces: [] }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id), loadCredits: async () => null }));
const mockOpen = jest.fn();
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpen(url) }));

// Jest's default window reports doubled text size; most tests want an ordinary iPhone.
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
  store = connectFakeStore(); mockKind = "personal";
  resetRouterMock(); jest.clearAllMocks(); setWindow(IPHONE); mockOpen.mockResolvedValue(undefined);
  mockLoad.mockResolvedValue({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false });
});

describe("Native plan paywall", () => {
  it("asks a slow store again, and sells once it answers", async () => {
    let answers = false;
    const refresh = jest.fn(async () => { if (answers) { store.ready.mockReturnValue(true); billingChanged(); } });
    store.ready.mockReturnValue(false);
    Object.assign(store, { refresh });
    await render(<PlanAndBilling />);
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "Continue with Personal" })).toBeNull();
    answers = true;
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: "Continue with Personal" })).toBeEnabled();
  });

  it("shows the store's prices and says what is bought before anything is charged", async () => {
    await renderPlus();
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith("s1"));
    // The two personal plans are swiped through; Business is apart, behind its own link.
    for (const plan of ["Personal", "Personal Plus"]) expect(screen.getByRole("button", { name: `Show ${plan}` })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show Business" })).toBeNull();
    expect(screen.getByRole("button", { name: "For a business? See Business" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monthly, $3.99 per month" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, $39.99 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Personal Plus" }));
    expect(screen.getByText("$39.99 / year")).toBeTruthy();
    expect(screen.getByText("Payment is charged to your Apple Account when you confirm.")).toBeTruthy();
    expect(screen.getByText(/renews by itself every year unless you cancel at least 24 hours before/)).toBeTruthy();
    expect(screen.getByText(/Settings > your name > Subscriptions/)).toBeTruthy();
    expect(store.purchase).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(screen.getByText("Free")).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
    expect(screen.queryByText(/RWF/)).toBeNull();
  });

  it("updates totals for every plan and shows no availability labels", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
    expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, $26.99 per year" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "For a business? See Business" }));
    expect(screen.getByRole("radio", { name: "Monthly, $9.99 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, $99.99 per year" })).toBeTruthy();
    expect(screen.queryByText("Limited rollout")).toBeNull();
    expect(screen.queryByRole("button", { name: /Compare/ })).toBeNull();
  });

  it("shows an existing legacy tier and trial truthfully, separate from commercial plan selection", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: "2026-12-10T08:00:00Z", onTrial: true });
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
    expect(await screen.findByText("Free")).toBeTruthy();
  });

  it("can be dismissed and opens the Terms and the privacy notice in the app", async () => {
    await render(<PlanAndBilling />);
    // The web price list has other prices and another way to pay, so it is never linked here.
    expect(screen.queryByRole("link", { name: "Billing details" })).toBeNull();
    await fireEvent.press(screen.getByRole("link", { name: "Privacy notice" }));
    expect(router.push).toHaveBeenLastCalledWith("/privacy-policy");
    await fireEvent.press(screen.getByRole("link", { name: "Terms of Use" }));
    expect(router.push).toHaveBeenLastCalledWith("/terms-of-use");
    expect(mockOpen).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Close plans" }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

  it("keeps the selected card, billing amount and continuation summary synchronized", async () => {
    // Business is bought in an organization Space, where the page opens on it.
    mockKind = "organization";
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "See the personal plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, $39.99 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "For a business? See Business" }));
    expect(screen.getByRole("header", { name: "OneLedger Business" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, $99.99 per year" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Business" }));
    expect(screen.getByText("$99.99 / year")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    expect(screen.queryByRole("button", { name: /^Show / })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "See the personal plans" }));
    expect(screen.getByRole("header", { name: "OneLedger Personal" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, $26.99 per year" })).toBeChecked();
  });

it("pins the price choices and continuation outside the scroller with a dark status bar that is never hidden", async () => {
  const stack = jest.spyOn(Stack, "Screen");
  try {
    await renderPlus();
    const scroll = screen.getByTestId("paywall-details-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).queryByRole("button", { name: "Continue with Personal Plus" })).toBeNull();
    expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with Personal Plus" })).toBeTruthy();
    const bar = within(screen.getByTestId("paywall-action-bar"));
    expect(bar.getByRole("radio", { name: "Monthly, $3.99 per month" })).toBeTruthy();
    expect(bar.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
    // The rooms are always pale, so the status bar is always dark, never hidden.
    expect(stack.mock.calls.at(-1)?.[0].options).toHaveProperty("statusBarStyle", "dark");
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarHidden");
  } finally { stack.mockRestore(); }
});

it("says payment is secure and cancellable below the button, and lays the current plan out in blocks", async () => {
  await render(<PlanAndBilling />);
  const bar = within(screen.getByTestId("paywall-action-bar"));
  expect(bar.getByText("Secure payment · Cancel anytime")).toBeTruthy();
  expect(screen.getByTestId("paywall-fade")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
  expect(await screen.findByText("Active allowances")).toBeTruthy();
  expect(screen.getByText("Detailed statements")).toBeTruthy();
  expect(screen.getByText("1 wallet")).toBeTruthy();
  expect(screen.queryByText("Active budgets")).toBeNull();
});

it("tints the page with the selected plan's colour", async () => {
  await renderPlus();
  const room = () => screen.getByTestId("paywall-room");
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planVipRoom });
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(room()).toHaveStyle({ backgroundColor: lightColors.planPersonalRoom });
});

it("keeps the pale plan colours in night mode", async () => {
  await renderPlus(<LaunchPaletteScope><PlanAndBilling /></LaunchPaletteScope>);
  expect(screen.getByTestId("paywall-room")).toHaveStyle({ backgroundColor: lightColors.planVipRoom });
});

it.each([
  ["large text", { ...IPHONE, fontScale: 2 }],
  ["a very short window", { ...IPHONE, width: 844, height: 390 }],
])("scrolls the price cards with %s so only the button and notice stay pinned", async (_case, window) => {
  setWindow(window);
  await renderPlus();
  const scroll = within(screen.getByTestId("paywall-details-scroll"));
  expect(scroll.getByRole("radio", { name: "Monthly, $3.99 per month" })).toBeTruthy();
  expect(scroll.getByRole("link", { name: "Privacy notice" })).toBeTruthy();
  expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with Personal Plus" })).toBeTruthy();
});

it("sizes the mascot box from the space left between the notch and the home bar", async () => {
  await renderPlus(<SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}><PlanAndBilling /></SafeAreaInsetsContext.Provider>);
  // (844 - 59 - 34) * 0.19: the four benefits need the rest.
  expect(screen.getByTestId("paywall-card-vip")).toHaveStyle({ width: 143, height: 143 });
});

it("gives the mascot box more room on a taller phone, up to its full share", async () => {
  setWindow({ ...IPHONE, width: 440, height: 956 });
  await renderPlus(<SafeAreaInsetsContext.Provider value={{ top: 62, bottom: 34, left: 0, right: 0 }}><PlanAndBilling /></SafeAreaInsetsContext.Provider>);
  // (956 - 62 - 34) * 0.26
  expect(screen.getByTestId("paywall-card-vip")).toHaveStyle({ width: 224, height: 224 });
});

it("offers monthly and yearly plans and retains the interval when switching paid tiers", async () => {
  await renderPlus();
  expect(screen.getByRole("radio", { name: "Yearly, $39.99 per year" })).toBeChecked();
  expect(screen.getByText("Recommended")).toBeTruthy();
  expect(screen.queryByRole("radio", { name: /^Weekly/ })).toBeNull();
  await fireEvent.press(screen.getByRole("radio", { name: "Monthly, $3.99 per month" }));
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(screen.getByRole("radio", { name: "Monthly, $2.69 per month" })).toBeChecked();
  await fireEvent.press(screen.getByRole("radio", { name: "Yearly, $26.99 per year" }));
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
  expect(screen.getByRole("radio", { name: "Yearly, $26.99 per year" })).toBeChecked();
  await fireEvent.press(screen.getByRole("button", { name: "For a business? See Business" }));
  expect(screen.getByRole("radio", { name: "Yearly, $99.99 per year" })).toBeChecked();
});

const subscribe = async () => {
  await fireEvent.press(screen.getByRole("button", { name: "Continue with Personal Plus" }));
  await fireEvent.press(screen.getByRole("button", { name: "Subscribe to Personal Plus" }));
};

it.each([
  ["confirmed", { status: "confirmed", trialEndsAt: null }, /You're on OneLedger Personal Plus/],
  ["waiting for approval", { status: "pending" }, /Waiting for approval.*Nothing is charged before that/],
  ["a change at the next renewal", { status: "scheduled" }, /stays until it renews, then changes to Personal Plus/],
  ["paid but not confirmed yet", { status: "processing", message: "Your payment went through." }, /Your payment went through/],
  ["refused", { status: "failed", message: "Only the owner of this Space can subscribe for it." }, /Only the owner/],
] as const)("tells the person when a purchase is %s", async (_name, result, text) => {
  store.purchase.mockResolvedValue(result);
  await renderPlus();
  await subscribe();
  expect(await screen.findByText(text)).toBeTruthy();
  expect(store.purchase).toHaveBeenCalledWith({ plan: "vip", interval: "yearly" }, "s1");
});

it("says nothing and changes nothing when Apple's sheet is cancelled", async () => {
  store.purchase.mockResolvedValue({ status: "cancelled" });
  await renderPlus();
  await subscribe();
  await waitFor(() => expect(store.purchase).toHaveBeenCalled());
  expect(screen.getByRole("button", { name: "Subscribe to Personal Plus" })).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("always offers Restore Purchases, and a way to cancel to someone who pays", async () => {
  mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: null, onTrial: false });
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("button", { name: "Restore purchases" }));
  expect(await screen.findByText("We found no active subscription for this Apple Account.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Manage or cancel subscription" }));
  expect(store.manage).toHaveBeenCalled();
});

it("doesn't send a Space that pays for nothing to Apple's page, where an old subscription restarts for someone else", async () => {
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
  await screen.findByText("Refresh current plan");
  expect(screen.queryByRole("button", { name: "Manage or cancel subscription" })).toBeNull();
});

it("shows no price and no working button for a product the App Store did not return", async () => {
  connectFakeStore({ missing: ["vip_yearly"] });
  await renderPlus();
  expect(screen.getByRole("radio", { name: "Yearly, not available right now" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue with Personal Plus" })).toBeDisabled();
  expect(screen.queryByText(/RWF/)).toBeNull();
});

describe("easy to see and touch", () => {
  const links = [["button", "Billing details"], ["button", "Restore purchases"], ["link", "Privacy notice"], ["link", "Terms of Use"], ["button", "Continue with Free"], ["button", "For a business? See Business"]] as const;
  it.each([
    ["an ordinary iPhone", IPHONE],
    ["a small iPhone", { width: 375, height: 667, scale: 2, fontScale: 1 }],
    ["large text", { ...IPHONE, fontScale: 2 }],
  ])("gives every small link 44 points on %s, with the price, period and renewal in view", async (_name, window) => {
    setWindow(window);
    await render(<PlanAndBilling />);
    await screen.findByRole("button", { name: "Continue with Free" });
    for (const [role, name] of links) expect(StyleSheet.flatten(screen.getByRole(role, { name }).props.style).minHeight).toBeGreaterThanOrEqual(44);
    expect(within(screen.getByTestId("paywall-action-bar")).getByText("$26.99 per year. Renews until you cancel.")).toBeTruthy();
  });

  it("outlines an unchosen price at 3:1 or more on its card and on every plan room", async () => {
    await render(<PlanAndBilling />);
    const drawn = String(StyleSheet.flatten(screen.getByRole("radio", { name: /^Monthly/ }).props.style).borderColor);
    const [r, g, b, a] = drawn.match(/[\d.]+/g)!.map(Number);
    // The outline is drawn over the card, which is white.
    const hex = "#" + [r, g, b].map((v) => Math.round(v * a + 255 * (1 - a)).toString(16).padStart(2, "0")).join("");
    for (const ground of [lightColors.surface, lightColors.planPersonalRoom, lightColors.planVipRoom, lightColors.planBusinessRoom]) expect(contrastRatio(hex, ground)).toBeGreaterThanOrEqual(3);
  });
});

describe("a subscription Apple shows that this Space doesn't have", () => {
  const openCurrent = async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    await screen.findByText("Refresh current plan");
  };
  it("is explained beside the Space's plan", async () => {
    connectFakeStore({ held: { plan: "vip", interval: "monthly" } });
    await openCurrent();
    expect(await screen.findByText(/pays for Personal Plus \(Monthly\), but not for this Space\. .*sign in to that account.*cancel it, wait until it ends/)).toBeTruthy();
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Manage or cancel subscription" })).toBeTruthy();
  });
  it("is said on the plans page itself, without opening Your plan", async () => {
    connectFakeStore({ held: { plan: "vip", interval: "monthly" } });
    await render(<PlanAndBilling />);
    expect(await screen.findByTestId("held-elsewhere")).toBeTruthy();
  });
  it("appears when they come back from Apple's page with a subscription for someone else", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", storedPlan: "personal_plus", granted: null, trialEndsAt: null, onTrial: false });
    const fake = connectFakeStore();
    await openCurrent();
    expect(screen.queryByTestId("held-elsewhere")).toBeNull();
    fake.held.mockResolvedValue({ plan: "vip", interval: "monthly" });
    await fireEvent.press(await screen.findByRole("button", { name: "Manage or cancel subscription" }));
    expect(await screen.findByTestId("held-elsewhere")).toBeTruthy();
  });
  it("says nothing when the Space has that plan, or the phone holds none", async () => {
    connectFakeStore({ held: { plan: "vip", interval: "monthly" } });
    mockLoad.mockResolvedValue({ plan: "household", storedPlan: "household", granted: null, trialEndsAt: null, onTrial: false });
    await openCurrent();
    expect(screen.queryByTestId("held-elsewhere")).toBeNull();
  });
});
