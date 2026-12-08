import { Stack } from "expo-router";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: "personal" } }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));
const mockOpen = jest.fn();
jest.mock("expo-linking", () => ({ openURL: (url: string) => mockOpen(url) }));

beforeEach(() => {
  resetRouterMock(); jest.clearAllMocks(); mockOpen.mockResolvedValue(undefined);
  mockLoad.mockResolvedValue({ plan: "free", trialEndsAt: null, onTrial: false });
});

describe("Native plan paywall", () => {
  it("compares published prices and previews a selection without charging or changing current access", async () => {
    await render(<PlanAndBilling />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledWith("s1"));
    for (const plan of ["Personal", "VIP", "Business"]) expect(screen.getByRole("button", { name: `Show ${plan}` })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Monthly, RWF 5,000 per month" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, RWF 60,000 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "Continue with VIP" }));
    expect(screen.getByText("RWF 60,000 / year")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Payments coming soon" })).toBeDisabled();
    expect(screen.getByText(/Your current plan stays unchanged/)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(screen.getByText("Free")).toBeTruthy();
    expect(mockOpen).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: /Restore/ })).toBeNull();
  });

  it("updates totals for every plan and labels limited rollout benefits", async () => {
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "Show Personal" }));
    expect(screen.getByRole("radio", { name: "Monthly, RWF 2,500 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 30,000 per year" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Show Business" }));
    expect(screen.getByRole("radio", { name: "Monthly, RWF 10,000 per month" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 120,000 per year" })).toBeTruthy();
    expect(screen.getByText("Limited rollout")).toBeTruthy();
    expect(screen.queryByText("Planned")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Compare all plan features" }));
    expect(screen.getAllByText("Available").length).toBeGreaterThan(0);
    expect(screen.queryByText("Planned")).toBeNull();
  });

  it("shows an existing legacy tier and trial truthfully, separate from commercial plan selection", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", trialEndsAt: "2026-12-10T08:00:00Z", onTrial: true });
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    expect(await screen.findByText("Personal Plus · Trial")).toBeTruthy();
    expect(screen.getByText(/Trial ends 10 December 2026/)).toBeTruthy();
  });

  it("does not invent a current plan on failure, and lets the user retry", async () => {
    mockLoad.mockRejectedValueOnce(new Error("Plan unavailable"));
    await render(<PlanAndBilling />);
    await fireEvent.press(screen.getByRole("button", { name: "View your current plan" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Free")).toBeTruthy();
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
    await fireEvent.press(screen.getByRole("radio", { name: "Yearly, RWF 60,000 per year" }));
    await fireEvent.press(screen.getByRole("button", { name: "Next plan" }));
    expect(screen.getByText("OneLedger Business")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 120,000 per year" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "Continue with Business" }));
    expect(screen.getByText("RWF 120,000 / year")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Back to plans" }));
    await fireEvent.press(screen.getByRole("button", { name: "Previous plan" }));
    expect(screen.getByText("OneLedger VIP")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Yearly, RWF 60,000 per year" })).toBeChecked();
  });

it("pins the continuation controls outside the scroller without native status-bar overrides", async () => {
  const stack = jest.spyOn(Stack, "Screen");
  try {
    await render(<PlanAndBilling />);
    const scroll = screen.getByTestId("paywall-details-scroll");
    expect(scroll.props.scrollEnabled).toBe(true);
    expect(scroll.props.nestedScrollEnabled).toBe(true);
    expect(within(scroll).queryByRole("button", { name: "Continue with VIP" })).toBeNull();
    expect(within(screen.getByTestId("paywall-action-bar")).getByRole("button", { name: "Continue with VIP" })).toBeTruthy();
    expect(within(scroll).getByRole("link", { name: "Privacy notice" })).toBeTruthy();
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarStyle");
    expect(stack.mock.calls.at(-1)?.[0].options).not.toHaveProperty("statusBarHidden");
  } finally { stack.mockRestore(); }
});
