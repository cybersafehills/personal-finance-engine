import { Dimensions } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { visibleSettingsGroups } from "@/features/settings/groups";
import { resetRouterMock, setParams } from "@/test/router-mock";

const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/router-mock"),
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
}));

jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal", kind: "personal" } }) }));
jest.mock("@/features/plan/queries", () => ({ loadPlan: async () => ({ plan: "free", storedPlan: "free", granted: null, trialEndsAt: null, onTrial: false }), loadCredits: async () => null }));

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
beforeEach(() => { resetRouterMock(); jest.clearAllMocks(); Dimensions.set({ window: IPHONE, screen: IPHONE }); });

it("offers plan information even while purchases are unavailable", () => {
  const rows = visibleSettingsGroups().flatMap((group) => group.rows);
  expect(rows.some((row) => row.route === "/plan-billing")).toBe(true);
});

it("sends a deep link to the plan screen onwards instead", async () => {
  setParams({ context: "onboarding", activation: "ios_tracking" });
  await render(<PlanAndBilling />);
  expect(mockRedirect).toHaveBeenCalledWith("/shortcuts");
  expect(screen.queryByText(/RWF/)).toBeNull();
});

it("shows the same mascot plan screen when this device can't buy, with list prices and checkout switched off", async () => {
  await render(<PlanAndBilling />);
  expect(screen.getByTestId("paywall-plan-carousel")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
  expect(screen.getByRole("radio", { name: "Monthly, $2.49 per month" })).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Yearly, $24.99 per year" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Continue with Personal Plus" })).toBeDisabled();
  expect(screen.getByText("Checkout coming soon · No payment today")).toBeTruthy();
  expect(screen.queryByText("Restore purchases")).toBeNull();
  // Only what is included, never a zero or "not included".
  expect(screen.getByText("1,200 credits a month for reports, statements, AI Insights, financial packs and invoice scans")).toBeTruthy();
  expect(screen.queryByText(/\b0\b|Not included/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Billing details" }));
  expect(screen.getByText(/can't be bought on this device yet/)).toBeTruthy();
});
