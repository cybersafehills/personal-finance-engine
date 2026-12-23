import { fireEvent, render, screen } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import { TabHeader as Header, type TabPage } from "@/components/shell/TabHeader";
import { resetRouterMock, router } from "@/test/router-mock";

const mockUnread = jest.fn();
const mockReview = jest.fn();
const mockSpace = { activeId: "w1", active: { id: "w1", name: "Personal", kind: "personal" }, spaces: [] as { id: string; name: string; kind: string }[], setActive: jest.fn() };
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ session: { user: { id: "u1", user_metadata: { full_name: "Aline Uwase" } } } }) }));
jest.mock("@/features/notifications/queries", () => ({ getUnreadNotificationCount: () => mockUnread() }));
jest.mock("@/features/transactions/queries", () => ({ getReviewQueueCount: () => mockReview() }));
jest.mock("@/offline/SyncStatusChip", () => ({ SyncStatusChip: () => null }));
jest.mock("@/features/ios-shortcuts/TrackingRing", () => ({ TrackingRing: () => null }));

const METRICS = { frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const TabHeader = ({ page }: { page: TabPage }) => <SafeAreaProvider initialMetrics={METRICS}><Header page={page} /></SafeAreaProvider>;
const PAGES: TabPage[] = ["index", "transactions", "plan", "inbox", "more"];
const labels = () => [...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")].map((n) => String(n.props.accessibilityLabel));

beforeEach(() => {
  resetRouterMock();
  mockSpace.spaces = [];
  mockUnread.mockReset().mockResolvedValue(0);
  mockReview.mockReset().mockResolvedValue(0);
});

describe("tab header", () => {
  it.each(PAGES)("%s always has Notifications", async (page) => {
    await render(<TabHeader page={page} />);
    await fireEvent.press(screen.getByRole("link", { name: "Notifications" }));
    expect(router.push).toHaveBeenLastCalledWith("/notifications");
  });

  it.each<TabPage>(["index", "more"])("%s has no Inbox button, and does not ask for its count", async (page) => {
    await render(<TabHeader page={page} />);
    await screen.findByRole("link", { name: "Notifications" });
    expect(screen.queryByRole("button", { name: /^Inbox/ })).toBeNull();
    expect(mockReview).not.toHaveBeenCalled();
  });

  it.each<TabPage>(["transactions", "plan", "inbox"])("%s has Inbox beside Notifications", async (page) => {
    await render(<TabHeader page={page} />);
    await fireEvent.press(screen.getByRole("button", { name: "Inbox" }));
    expect(router.navigate).toHaveBeenLastCalledWith("/inbox");
  });

  it("each page adds at most one action of its own", async () => {
    const own: Record<string, string[]> = {};
    for (const page of PAGES) {
      const view = await render(<TabHeader page={page} />);
      own[page] = labels().filter((l) => !["Inbox", "Notifications"].includes(l));
      await view.unmount();
    }
    expect(own).toEqual({
      index: ["Your profile", "Search transactions"],
      transactions: ["Add transaction"],
      plan: [],
      inbox: [],
      more: [expect.stringMatching(/^Theme: /)],
    });
  });

  it("names the page, except Home, which shows you", async () => {
    const view = await render(<TabHeader page="plan" />);
    expect(screen.getByRole("header", { name: "Plan" })).toBeTruthy();
    await view.unmount();
    await render(<TabHeader page="index" />);
    expect(screen.queryByRole("header")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Your profile" }));
    expect(router.push).toHaveBeenLastCalledWith("/profile");
  });

  it("counts what waits for a decision on Inbox and unread notifications on the bell", async () => {
    mockUnread.mockResolvedValue(3);
    mockReview.mockResolvedValue(120);
    await render(<TabHeader page="plan" />);
    expect(await screen.findByRole("link", { name: "Notifications, 3 unread" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Inbox, 120 items need your attention" })).toBeTruthy();
    expect(screen.getByText("99+")).toBeTruthy();
  });

  it("opens a fresh, focused search from Home and the add form from Transactions", async () => {
    const view = await render(<TabHeader page="index" />);
    await fireEvent.press(screen.getByRole("button", { name: "Search transactions" }));
    expect(router.navigate).toHaveBeenLastCalledWith({ pathname: "/transactions", params: { focusSearch: expect.any(String), reset: expect.any(String), accountId: "", walletName: "", category: "", period: "all" } });
    await view.unmount();
    await render(<TabHeader page="transactions" />);
    await fireEvent.press(screen.getByRole("button", { name: "Add transaction" }));
    expect(router.push).toHaveBeenLastCalledWith("/add-transaction");
  });

  it("changes Space under the page's name only when there is more than one", async () => {
    mockSpace.spaces = [{ id: "w1", name: "Personal", kind: "personal" }, { id: "w2", name: "Household", kind: "household" }];
    await render(<TabHeader page="plan" />);
    await fireEvent.press(screen.getByRole("button", { name: "Space: Personal. Change Space" }));
    await fireEvent.press(screen.getByRole("radio", { name: /^Household/ }));
    expect(mockSpace.setActive).toHaveBeenCalledWith("w2");
  });

  it("lets VoiceOver reach every row of the Space menu, and close it", async () => {
    mockSpace.spaces = [{ id: "w1", name: "Personal", kind: "personal" }, { id: "w2", name: "Household", kind: "household" }];
    await render(<TabHeader page="transactions" />);
    await fireEvent.press(screen.getByRole("button", { name: "Space: Personal. Change Space" }));
    const rows = [...screen.getAllByRole("radio"), screen.getByRole("button", { name: "Space & members" }), screen.getByRole("button", { name: "Create a Space" })];
    expect(rows).toHaveLength(4);
    // iOS reads an accessible view and everything inside it as one item, so nothing around a row may be one.
    for (const row of rows) for (let up = row.parent; up; up = up.parent) expect(up.props.accessible).not.toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "Close menu" }));
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("keeps the Space menu off More, however many Spaces there are", async () => {
    mockSpace.spaces = [{ id: "w1", name: "Personal", kind: "personal" }, { id: "w2", name: "Household", kind: "household" }];
    await render(<TabHeader page="more" />);
    expect(screen.getByRole("header", { name: "More" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Change Space/ })).toBeNull();
  });
});
