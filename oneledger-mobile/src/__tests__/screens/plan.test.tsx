import { fireEvent, render, screen } from "@testing-library/react-native";

import PlanAndBilling from "@/app/(app)/plan";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "s1", active: { name: "Personal" } }) }));
const mockLoad = jest.fn();
jest.mock("@/features/plan/queries", () => ({ loadPlan: (id: string) => mockLoad(id) }));

beforeEach(() => {
  resetRouterMock();
  jest.clearAllMocks();
  mockLoad.mockResolvedValue({ plan: "free", trialEndsAt: null, onTrial: false });
});

describe("Plan & billing screen", () => {
  it("shows the current plan and all four plans, with nothing to buy", async () => {
    await render(<PlanAndBilling />);
    expect(await screen.findByText("This Space is on the Free plan.")).toBeTruthy();
    expect(mockLoad).toHaveBeenCalledWith("s1");
    for (const name of ["Free", "Personal Plus", "Household", "Business"]) expect(screen.getByText(name)).toBeTruthy();
    expect(screen.getAllByText("Current")).toHaveLength(1);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });

  it("shows when a trial ends", async () => {
    mockLoad.mockResolvedValue({ plan: "personal_plus", trialEndsAt: "2026-12-10T08:00:00Z", onTrial: true });
    await render(<PlanAndBilling />);
    expect(await screen.findByText("This Space is on the Personal Plus plan (trial).")).toBeTruthy();
    expect(screen.getByText(/Your trial runs until 10 December 2026/)).toBeTruthy();
  });

  it("names no plan when it cannot be read, and retries", async () => {
    mockLoad.mockRejectedValueOnce(new Error("x"));
    await render(<PlanAndBilling />);
    const retry = await screen.findByRole("button", { name: "Try again" });
    expect(screen.queryByText(/This Space is on/)).toBeNull();
    await fireEvent.press(retry);
    expect(await screen.findByText("This Space is on the Free plan.")).toBeTruthy();
  });
});
