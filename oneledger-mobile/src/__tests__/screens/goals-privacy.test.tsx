import { render, screen } from "@testing-library/react-native";

import Goals from "@/app/(app)/goals";
import { PrivacyProvider } from "@/features/privacy/PrivacyProvider";

const mockStoreGet = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: () => mockStoreGet(), set: async () => {} } }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: null }) }));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ active: null, activeId: "w1" }) }));
jest.mock("@/features/goals/management", () => ({ canManageGoals: async () => false }));
jest.mock("@/features/goals/GoalManagement", () => ({ NewGoalControl: () => null, ArchiveGoalControl: () => null }));
jest.mock("@/features/goals/GoalContributions", () => ({ GoalContributions: () => null }));
jest.mock("@/features/goals/queries", () => ({
  getGoals: async () => [{ id: "g1", name: "School fees", type: "general_savings", currency: "RWF", targetMinor: 200000, currentMinor: 136000, targetDate: null, status: "active", progress: null }],
}));

const show = (prefs: object) => {
  mockStoreGet.mockResolvedValue(JSON.stringify(prefs));
  return render(<PrivacyProvider userId="u1"><Goals /></PrivacyProvider>);
};

describe("Goals screen privacy", () => {
  it("keeps showing amounts on this screen when only the eye is closed", async () => {
    await show({ hidden: true });
    expect(await screen.findByText(/RWF 136,000/)).toBeTruthy();
  });

  it("hides amounts, the bar and the percentage under full privacy", async () => {
    await show({ full: true });
    expect(await screen.findByText("School fees")).toBeTruthy();
    expect(await screen.findByText("Amounts hidden")).toBeTruthy();
    expect(screen.queryByText(/136,000|200,000|% there/)).toBeNull();
    expect(screen.queryByLabelText("School fees progress")).toBeNull();
  });
});
