import { render, screen } from "@testing-library/react-native";
import PlanAndBilling from "@/app/(app)/plan-billing";
import { visibleSettingsGroups } from "@/features/settings/groups";
import { resetRouterMock, setParams } from "@/test/router-mock";

const mockRedirect = jest.fn();
jest.mock("expo-router", () => ({
  ...jest.requireActual("@/test/router-mock"),
  Redirect: ({ href }: { href: string }) => { mockRedirect(href); return null; },
}));

beforeEach(() => { resetRouterMock(); jest.clearAllMocks(); });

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
