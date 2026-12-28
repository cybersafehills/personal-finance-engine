import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import BudgetCategories from "@/app/(app)/budget-categories";
import type { CategoryGroup } from "@/features/budgets/category-groups";
import { resetLocaleForTests, setLocale } from "@/i18n/store";

const mockLoad = jest.fn();
const mockCanLink = jest.fn();
const mockSave = jest.fn();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({
  useSessionUserId: () => "user-a", useSession: () => ({ session: { user: { id: "user-a" } } }),
}));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => ({ activeId: "space-a" }) }));
jest.mock("@/features/budgets/allocation-editor", () => ({ ALLOCATION_TYPES: ["ESSENTIALS", "INVESTING", "EMERGENCY", "WANTS"] }));
jest.mock("@/features/budgets/category-groups", () => ({
  loadCategoryGroups: (s: unknown) => mockLoad(s),
  canLinkCategories: (id: string) => mockCanLink(id),
  saveCategoryGroup: (...a: unknown[]) => mockSave(...a),
}));

const food = (group: CategoryGroup["group"]): CategoryGroup[] => [{ category: "Food", group, payments: 1 }];

beforeEach(() => {
  mockLoad.mockReset().mockResolvedValue(food(null));
  mockCanLink.mockReset().mockResolvedValue(true);
  mockSave.mockReset().mockResolvedValue("saved");
});
afterEach(() => resetLocaleForTests());

describe("Budget groups screen", () => {
  it("lets the owner put a category in a group", async () => {
    await render(<BudgetCategories />);
    expect(await screen.findByText("Not counted yet")).toBeTruthy();
    expect(screen.getByText("1 transaction")).toBeTruthy();
    mockLoad.mockResolvedValue(food("ESSENTIALS"));
    await fireEvent.press(screen.getByText("Food"));
    await fireEvent.press(await screen.findByLabelText("Essentials"));
    await waitFor(() => expect(mockSave).toHaveBeenCalledWith({ workspaceId: "space-a", userId: "user-a" }, "Food", "ESSENTIALS"));
    expect(await screen.findByText("Essentials")).toBeTruthy();
    expect(screen.queryByText("Not counted yet")).toBeNull();
  });

  it.each([
    ["unavailable", "Couldn’t save that choice. Check your connection and try again."],
    ["denied", "Only the owner of this Space can choose budget groups."],
  ])("says so when the save is %s", async (result, message) => {
    mockSave.mockResolvedValue(result);
    await render(<BudgetCategories />);
    await fireEvent.press(await screen.findByText("Food"));
    await fireEvent.press(await screen.findByLabelText("Wants"));
    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByText("Not counted yet")).toBeTruthy();
  });

  it("shows the groups but no choice to someone who is not the owner", async () => {
    mockCanLink.mockResolvedValue(false);
    await render(<BudgetCategories />);
    expect(await screen.findByText("Only the owner of this Space can choose budget groups.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Food"));
    expect(screen.queryByLabelText("Essentials")).toBeNull();
  });

  it("offers a retry when the list cannot be read, and explains an empty one", async () => {
    mockLoad.mockRejectedValueOnce(new Error("offline")).mockResolvedValue([]);
    await render(<BudgetCategories />);
    expect(await screen.findByText("Couldn’t load your categories.")).toBeTruthy();
    await fireEvent.press(screen.getByText("Try again"));
    expect(await screen.findByText("No categories yet")).toBeTruthy();
  });

  it("speaks French", async () => {
    setLocale("fr", { persist: false });
    await render(<BudgetCategories />);
    expect(await screen.findByText("Pas encore comptée")).toBeTruthy();
    await fireEvent.press(screen.getByText("Food"));
    expect(await screen.findByLabelText("Essentiels")).toBeTruthy();
  });
});
