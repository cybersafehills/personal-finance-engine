import { render, screen } from "@testing-library/react-native";

import { PlanRecurring } from "../PlanRecurring";

let mockOn = true;
const mockList = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1" }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ active: { id: "w1", role: "owner" }, activeId: "w1" }) }));
jest.mock("@/features/more/flags-cache", () => ({ useMoreFlags: () => ({ recurring: mockOn }) }));
jest.mock("../display", () => ({ ...jest.requireActual("../display"), kigaliToday: () => "2026-12-18" }));
jest.mock("../queries", () => ({ listRecurring: () => mockList() }));

const row = (id: string, name: string, nextDueDate: string, status = "active") => ({
  id, name, direction: "out", amountMinor: 5000, amountVaries: false, currency: "RWF", accountId: null, accountName: null,
  counterpartyName: null, cadence: "monthly", intervalCount: 1, anchorDate: "2026-01-01", nextDueDate, endsOn: null,
  reminderDaysBefore: 1, status, lastSettledOn: null, lastSettledAction: null, settledByMatch: false, note: null, sourceTransactionId: null,
});

beforeEach(() => { mockOn = true; mockList.mockReset(); });

describe("Recurring on the Plan tab", () => {
  it("shows the next three due and how many more there are", async () => {
    mockList.mockResolvedValue([row("1", "Rent", "2026-12-18"), row("2", "Water", "2026-12-19"), row("3", "Fees", "2026-12-30"),
      row("4", "Gym", "2027-01-02"), row("5", "Old", "2027-01-01", "paused")]);
    await render(<PlanRecurring workspaceId="w1" />);
    expect(await screen.findByText("Rent")).toBeTruthy();
    expect(screen.getByText("Due today")).toBeTruthy();
    expect(screen.queryByText("Gym")).toBeNull();
    expect(screen.getByText("1 more in All recurring")).toBeTruthy();
  });
  it("offers to add one when there are none", async () => {
    mockList.mockResolvedValue([]);
    await render(<PlanRecurring workspaceId="w1" />);
    expect(await screen.findByText("Add a recurring payment")).toBeTruthy();
  });
  it("is not there when the feature is off", async () => {
    mockOn = false;
    await render(<PlanRecurring workspaceId="w1" />);
    expect(screen.queryByText("Recurring")).toBeNull();
    expect(mockList).not.toHaveBeenCalled();
  });
});
