import { Dimensions } from "react-native";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import Settings from "@/app/(app)/settings";
import { connectBillingProvider } from "@/features/plan/billing";
import { visibleSettingsGroups } from "@/features/settings/groups";
import { connectFakeStore } from "@/test/fake-store";
import { resetRouterMock, setParams } from "@/test/router-mock";

const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/router-mock"),
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
}));

const mockSpaces = [{ id: "s1", name: "Personal", kind: "personal", role: "owner" }, { id: "org", name: "Shop", kind: "organization", role: "owner" }, { id: "theirs", name: "Theirs", kind: "household", role: "member" }];
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: mockSpaces[0], spaces: mockSpaces }) }));
jest.mock("@/features/ios-shortcuts/IosStatusCard", () => ({ useTrackingDevice: () => ({ data: { device: null, finished: false, delivery: null, now: 0 }, error: null, loading: false }) }));
jest.mock("@/features/lock/LockProvider", () => ({ useLock: () => ({ loading: false, available: true, enabled: false }) }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { email: "me@example.com" } }, signOut: jest.fn() }) }));
const mockLoadPlan = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoadPlan(id), loadCredits: async () => null }));
const state = (plan: string) => ({ plan, storedPlan: plan, granted: null, trialEndsAt: null, onTrial: false });

const IPHONE = { width: 390, height: 844, scale: 3, fontScale: 1 };
beforeEach(() => { resetRouterMock(); jest.clearAllMocks(); connectBillingProvider(null); mockLoadPlan.mockImplementation(async () => state("free")); Dimensions.set({ window: IPHONE, screen: IPHONE }); });

const planRow = (o?: { hasPaidPlan?: boolean }) => visibleSettingsGroups(o).flatMap((group) => group.rows).some((row) => row.route === "/plan-billing");
it("lists Plan & billing only while plans can be bought, or for someone who has one", () => {
  expect(planRow()).toBe(false);
  expect(visibleSettingsGroups().some((group) => group.key === "plan")).toBe(false);
  expect(planRow({ hasPaidPlan: true })).toBe(true);
  connectFakeStore();
  expect(planRow()).toBe(true);
});

describe("Settings with nothing to buy", () => {
  it("shows no plan row and no plans card to someone on Free", async () => {
    await render(<Settings />);
    await waitFor(() => expect(mockLoadPlan).toHaveBeenCalledWith("s1"));
    expect(screen.queryByText("Plan & billing")).toBeNull();
    expect(screen.queryByRole("link", { name: "Explore plans" })).toBeNull();
  });
  it("keeps the row for someone who pays for another Space they own", async () => {
    mockLoadPlan.mockImplementation(async (id: string) => state(id === "org" ? "business" : "free"));
    await render(<Settings />);
    expect(await screen.findByText("Plan & billing")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Explore plans" })).toBeNull();
    // Someone else pays for a Space they only belong to.
    expect(mockLoadPlan).not.toHaveBeenCalledWith("theirs");
  });
  it("does not guess when the plan can't be read", async () => {
    mockLoadPlan.mockRejectedValue(new Error("offline"));
    await render(<Settings />);
    await waitFor(() => expect(mockLoadPlan).toHaveBeenCalled());
    expect(screen.queryByText("Plan & billing")).toBeNull();
  });
});

it("sends a deep link to the plan screen onwards instead", async () => {
  setParams({ context: "onboarding", activation: "ios_tracking" });
  await render(<PlanAndBilling />);
  expect(mockRedirect).toHaveBeenCalledWith("/shortcuts");
  expect(screen.queryByText(/RWF/)).toBeNull();
});

it("shows no price, no buy button and no promise when this device can't buy", async () => {
  await render(<PlanAndBilling />);
  expect(screen.getByTestId("paywall-plan-carousel")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Show Personal Plus" }));
  expect(screen.queryByRole("radio")).toBeNull();
  expect(screen.queryByText(/\$|RWF|coming soon/i)).toBeNull();
  expect(screen.queryByRole("button", { name: /Continue with Personal/ })).toBeNull();
  expect(screen.getByText(/can't buy or change a plan here right now/)).toBeTruthy();
  expect(screen.queryByText("Restore purchases")).toBeNull();
  // Only what is included, never a zero or "not included".
  expect(screen.getByText("1,200 credits a month for reports, statements, AI Insights and invoice scans")).toBeTruthy();
  expect(screen.queryByText(/\b0\b|Not included/)).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Billing details" }));
  expect(screen.getByText(/can't be bought on this device right now/)).toBeTruthy();
  expect(screen.queryByText(/\$/)).toBeNull();
});

it("still restores when the server takes payments but the App Store lists nothing to buy", async () => {
  const store = connectFakeStore();
  store.ready.mockReturnValue(false);
  connectBillingProvider({ ...store, canRestore: () => true } as never);
  await render(<PlanAndBilling />);
  await fireEvent.press(screen.getByRole("button", { name: "Restore purchases" }));
  expect(await screen.findByText("We found no active subscription for this Apple Account.")).toBeTruthy();
});
