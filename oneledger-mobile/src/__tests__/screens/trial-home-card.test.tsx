import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { TrialHomeCard } from "@/features/plan/TrialHomeCard";
import { trialProgress, trialSchedule } from "@/features/plan/trial";
import { resetRouterMock, router } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1" }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));
const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (key: string) => mockStore.get(key) ?? null,
  set: async (key: string, value: string) => { mockStore.set(key, value); },
} }));

const inDays = (days: number) => new Date(Date.now() + days * 86_400_000 - 60_000).toISOString();
beforeEach(() => { resetRouterMock(); jest.clearAllMocks(); mockStore.clear(); });

describe("Home trial card", () => {
  it("shows the days left, opens plans, and stays dismissed for that trial", async () => {
    mockLoad.mockResolvedValue({ plan: "household", trialEndsAt: inDays(5), onTrial: true });
    const first = await render(<TrialHomeCard userId="u1" spaceId="s1" />);
    expect(await screen.findByText("5 days remaining")).toBeTruthy();
    expect(screen.getByText("Your OneLedger VIP trial")).toBeTruthy();
    expect(screen.getByText(/2 of 7 days used · ends /)).toBeTruthy();
    expect(screen.queryByText(/payment/i)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Manage my trial" }));
    expect(router.push).toHaveBeenCalledWith("/plan-billing");
    await fireEvent.press(screen.getByRole("button", { name: "Dismiss trial reminder" }));
    expect(screen.queryByText("5 days remaining")).toBeNull();
    await first.unmount();
    await render(<TrialHomeCard userId="u1" spaceId="s1" />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalledTimes(2));
    expect(screen.queryByText("5 days remaining")).toBeNull();
  });

  it("shows nothing without a running trial", async () => {
    mockLoad.mockResolvedValue({ plan: "free", trialEndsAt: null, onTrial: false });
    await render(<TrialHomeCard userId="u1" spaceId="s1" />);
    await waitFor(() => expect(mockLoad).toHaveBeenCalled());
    expect(screen.queryByRole("button", { name: "Manage my trial" })).toBeNull();
  });

  it("does not count used days for a trial longer than seven days", () => {
    const now = Date.parse("2026-12-09T08:00:00Z");
    expect(trialProgress("2026-12-30T08:00:00Z", now)).toEqual({ daysLeft: 21, daysUsed: null });
    expect(trialSchedule(now)).toEqual({ remindOn: "2026-12-14T08:00:00.000Z", firstPaymentOn: "2026-12-16T08:00:00.000Z" });
  });
});
