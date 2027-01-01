import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import type { Budget } from "@/features/budgets/types";
import { fixToday } from "@/test/fix-today";
import { resetRouterMock, router } from "@/test/router-mock";

import Plan from "@/app/(app)/(tabs)/plan";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";
import { PartnerPreviewProvider, usePartnerPreview } from "@/features/partners/PartnerPreviewProvider";
import { Button } from "@/components/ds";

const mockFetchBudgets = jest.fn();
const mockCanEdit = jest.fn();
const mockGoals = jest.fn(), mockStoreGet = jest.fn();
jest.mock("@/features/goals/queries", () => ({ getGoals: () => mockGoals() }));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: () => mockStoreGet(), set: async () => {} } }));
jest.mock("@/features/budgets/budget-lifecycle", () => ({ loadDraftBudgets: async () => [] }));
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/api/mobile-api", () => ({ fetchBudgets: () => mockFetchBudgets() }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1",
  useSession: () => ({ session: { user: { id: "user-a" } } }),
}));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({
  useActiveSpace: () => ({ activeId: "space-a" }),
}));
jest.mock("@/features/budgets/allocation-editor", () => ({
  canEditAllocations: (workspaceId: string) => mockCanEdit(workspaceId),
}));

const budget: Budget = {
  id: "b1",
  name: "November",
  currency: "RWF",
  periodStart: "2026-11-01",
  periodEnd: "2026-11-30",
  elapsedFraction: 0.5,
  actualIncomeMinor: 300000,
  allocations: [
    {
      type: "ESSENTIALS",
      label: "Essentials",
      targetMinor: 100000,
      actualMinor: 120000,
      remainingMinor: -20000,
      percentConsumed: 120,
      projectedMinor: 150000,
      status: "exceeded",
    },
    {
      type: "WANTS",
      label: "Wants",
      targetMinor: 60000,
      actualMinor: 10000,
      remainingMinor: 50000,
      percentConsumed: 16.7,
      projectedMinor: null,
      status: "healthy",
    },
  ],
  alerts: [{ id: "a1", severity: "warning", message: "Essentials exceeded its target." }],
  uncategorizedCount: 2,
  uncategorizedMinor: 9000,
  unmappedCount: 0,
  unmappedMinor: 0,
};

afterEach(() => { jest.useRealTimers(); });

beforeEach(() => {
  fixToday("2026-11-23T12:00:00Z");
  resetRouterMock();
  mockFetchBudgets.mockReset();
  mockCanEdit.mockReset().mockResolvedValue(false);
});

const goal = (id: string, name: string, status = "active") => ({ id, name, type: "general_savings", currency: "RWF", targetMinor: 200000, currentMinor: 136000, targetDate: null, status, progress: null });

beforeEach(() => {
  mockGoals.mockReset().mockResolvedValue([goal("g1", "School fees"), goal("g2", "Emergency"), goal("g3", "Laptop"), goal("g4", "Old trip", "archived")]);
  mockStoreGet.mockReset().mockResolvedValue(null);
});

describe("Plan tab", () => {
  it("shows the first active goals and the way to the rest", async () => {
    mockFetchBudgets.mockResolvedValue({ ok: true, budgets: [budget] });
    await render(<Plan />);
    expect(await screen.findByText("School fees")).toBeTruthy();
    expect(screen.getByText("Emergency")).toBeTruthy();
    expect(screen.queryByText("Laptop")).toBeNull();
    expect(screen.queryByText("Old trip")).toBeNull();
    expect(screen.getByText("1 more in All goals")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "All goals" }));
    expect(router.push).toHaveBeenLastCalledWith("/goals");
  });

  it("hides budget and goal amounts, bars and alert wording with the eye", async () => {
    mockStoreGet.mockResolvedValue(JSON.stringify({ hidden: true }));
    mockFetchBudgets.mockResolvedValue({ ok: true, budgets: [budget] });
    await render(<PrivacyProvider userId="user-a"><Plan /></PrivacyProvider>);
    await screen.findByText("School fees");
    await waitFor(() => expect(screen.getByText("Show amounts to read the alerts.")).toBeTruthy());
    expect(screen.queryByText(/RWF/)).toBeNull();
    expect(screen.queryByText("Essentials exceeded its target.")).toBeNull();
    expect(screen.queryByLabelText(/budget used|progress/)).toBeNull();
    // What's wrong is still said, without a figure.
    expect(screen.getAllByText("Over budget")).toHaveLength(2);
  });

  it("offers a retry when goals fail, without hiding the budget", async () => {
    mockGoals.mockRejectedValue(new Error("offline"));
    mockFetchBudgets.mockResolvedValue({ ok: true, budgets: [budget] });
    await render(<Plan />);
    expect(await screen.findByText("Retry goals")).toBeTruthy();
    expect(screen.getByText("November")).toBeTruthy();
    expect(screen.queryByText("No active goals.")).toBeNull();
  });
});

jest.mock("@/features/partners/feed", () => ({ fetchPartnerFeed: jest.fn(async () => ({ enabled: false, placements: {}, offers: [] })) }));
function Start(){ const p=usePartnerPreview(); return <Button label="start preview" onPress={p.start}/>; }
it("shows the slim sponsored bar on the Plan tab once a budget has loaded and the preview is on", async () => {
  mockCanEdit.mockResolvedValue(false);
  mockFetchBudgets.mockResolvedValue({ ok: true, budgets: [budget] });
  await render(<PartnerPreviewProvider><Start/><Plan/></PartnerPreviewProvider>);
  await screen.findByText("November");
  await fireEvent.press(screen.getByRole("button",{name:"start preview"}));
  expect(screen.queryByTestId("partner-bar")).toBeTruthy();
});
