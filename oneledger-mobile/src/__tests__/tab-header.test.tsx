import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { SafeAreaProvider } from "react-native-safe-area-context";

import { TabHeader as Header, type TabPage } from "@/components/shell/TabHeader";
import { setLocale } from "@/i18n";
import { resetRouterMock, router } from "@/test/router-mock";

const mockUnread = jest.fn();
const mockReview = jest.fn();
const mockSignOut = jest.fn();
const mockSaveRegion = jest.fn();
const mockProfile: { state: unknown } = { state: null };
const mockSpace = { activeId: "w1", active: { id: "w1", name: "Personal", kind: "personal" }, spaces: [] as { id: string; name: string; kind: string }[], setActive: jest.fn() };
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/spaces/ActiveSpaceProvider", () => ({ useActiveSpace: () => mockSpace }));
jest.mock("@/features/auth/SessionProvider", () => ({ useSessionUserId: () => "u1", useSession: () => ({ signOut: mockSignOut, session: { user: { id: "u1", user_metadata: { full_name: "Aline Uwase" } } } }) }));
jest.mock("@/features/notifications/queries", () => ({ getUnreadNotificationCount: () => mockUnread() }));
jest.mock("@/features/transactions/queries", () => ({ getReviewQueueCount: () => mockReview() }));
jest.mock("@/features/profile/ProfileProvider", () => ({ useProfile: () => mockProfile.state }));
jest.mock("@/features/profile/region", () => ({ saveRegion: (...args: unknown[]) => mockSaveRegion(...args) }));
jest.mock("@/offline/SyncStatusChip", () => ({ SyncStatusChip: () => null }));
jest.mock("@/features/ios-shortcuts/TrackingRing", () => ({ TrackingRing: () => null }));

const METRICS = { frame: { x: 0, y: 0, width: 393, height: 852 }, insets: { top: 59, bottom: 34, left: 0, right: 0 } };
const TabHeader = ({ page }: { page: TabPage }) => <SafeAreaProvider initialMetrics={METRICS}><Header page={page} /></SafeAreaProvider>;
const PAGES: TabPage[] = ["index", "transactions", "plan", "inbox", "more"];
const labels = () => [...screen.queryAllByRole("button"), ...screen.queryAllByRole("link")].map((n) => String(n.props.accessibilityLabel));

beforeEach(() => {
  resetRouterMock();
  mockSpace.spaces = [];
  mockProfile.state = null;
  mockSignOut.mockReset().mockResolvedValue(undefined);
  mockSaveRegion.mockReset().mockResolvedValue({ ok: true });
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

describe("holding your picture on Home", () => {
  const profile = { id: "u1", name: "Aline Uwase", email: "a@example.com", country: "RW", currency: "RWF", timezone: "Africa/Kigali", locale: "en", avatar: { kind: "initials" } };
  const hold = async () => {
    await render(<TabHeader page="index" />);
    await fireEvent(screen.getByRole("button", { name: "Your profile" }), "longPress");
  };
  afterEach(async () => { await act(async () => setLocale("en")); });

  it("opens My Profile, Settings, Language and Sign out, each reachable by VoiceOver, and closes", async () => {
    await hold();
    const rows = [screen.getByRole("link", { name: "My Profile" }), screen.getByRole("link", { name: "Settings" }), screen.getByRole("button", { name: /^Language/ }), screen.getByRole("button", { name: "Sign out" })];
    for (const row of rows) for (let up = row.parent; up; up = up.parent) expect(up.props.accessible).not.toBe(true);
    expect(router.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Close menu" }));
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("goes to the profile from My Profile and closes behind itself", async () => {
    await hold();
    await fireEvent.press(screen.getByRole("link", { name: "My Profile" }));
    expect(router.push).toHaveBeenLastCalledWith("/profile");
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("a tap still goes to the profile, with no menu", async () => {
    await render(<TabHeader page="index" />);
    await fireEvent.press(screen.getByRole("button", { name: "Your profile" }));
    expect(router.push).toHaveBeenLastCalledWith("/profile");
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("a hold that arrives late, as a tap, still opens the menu", async () => {
    await render(<TabHeader page="index" />);
    const picture = screen.getByRole("button", { name: "Your profile" });
    await fireEvent(picture, "pressIn", { nativeEvent: { timestamp: 1_000 } });
    await fireEvent(picture, "press", { nativeEvent: { timestamp: 1_900 } });
    expect(router.push).not.toHaveBeenCalled();
    expect(screen.getByTestId("profile-menu")).toBeTruthy();
  });

  it("a screen reader can open it without holding", async () => {
    await render(<TabHeader page="index" />);
    await fireEvent(screen.getByRole("button", { name: "Your profile" }), "accessibilityAction", { nativeEvent: { actionName: "menu" } });
    expect(screen.getByTestId("profile-menu")).toBeTruthy();
  });

  it("goes to Settings and closes behind itself", async () => {
    await hold();
    await fireEvent.press(screen.getByRole("link", { name: "Settings" }));
    expect(router.push).toHaveBeenLastCalledWith("/settings");
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });

  it("signs out only after the confirmation", async () => {
    await hold();
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    expect(mockSignOut).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Sign out of OneLedger" }));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledTimes(1));
  });

  it("changes the language in place and saves it to the account", async () => {
    mockProfile.state = { profile, refresh: jest.fn().mockResolvedValue(undefined) };
    await hold();
    await fireEvent.press(screen.getByRole("button", { name: /^Language/ }));
    await fireEvent.press(screen.getByRole("radio", { name: "Français" }));
    await waitFor(() => expect(mockSaveRegion).toHaveBeenCalledWith("u1", expect.objectContaining({ locale: "fr" }), expect.objectContaining({ locale: "en" })));
    expect(await screen.findByRole("button", { name: /^Langue/ })).toBeTruthy();
  });

  it("opens the full language page while the profile is not loaded", async () => {
    await hold();
    await fireEvent.press(screen.getByRole("button", { name: /^Language/ }));
    expect(router.push).toHaveBeenLastCalledWith({ pathname: "/regional-preferences", params: { open: "locale" } });
    expect(screen.queryByTestId("profile-menu")).toBeNull();
  });
});
