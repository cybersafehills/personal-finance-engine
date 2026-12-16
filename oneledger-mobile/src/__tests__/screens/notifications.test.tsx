import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import NotificationsScreen from "@/app/(app)/notifications";
import type { NotificationRow } from "@/features/notifications/queries";
import { resetRouterMock, router } from "@/test/router-mock";

const mockGet = jest.fn();
const mockMarkRead = jest.fn();
const mockMarkAll = jest.fn();

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
const mockPush = { offered: false };
jest.mock("@/features/push/push", () => ({
  get pushOffered() { return mockPush.offered; },
  pushSupported: true,
  isPushEnabled: async () => false,
  enablePush: jest.fn(),
  disablePush: jest.fn(),
}));
jest.mock("@/features/notifications/queries", () => ({
  MARK_READ_FAILED: "Couldn't update this notification. Check your connection and try again.",
  getNotifications: () => mockGet(),
  markNotificationRead: (id: string) => mockMarkRead(id),
  markAllNotificationsRead: () => mockMarkAll(),
}));

const TX = "11111111-2222-3333-4444-555555555555";

const note = (over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: "n1",
  eventKey: "budget.threshold",
  title: "Budget nearing its limit",
  body: "Wants has used 80% of its target.",
  createdAt: "2026-11-14T10:00:00Z",
  readAt: null,
  resourceType: "budget",
  resourceId: "b1",
  ...over,
});

beforeEach(() => {
  resetRouterMock();
  [mockGet, mockMarkRead, mockMarkAll].forEach((m) => m.mockReset());
  mockMarkRead.mockResolvedValue(undefined);
  mockMarkAll.mockResolvedValue(undefined);
});

describe("Notifications screen", () => {
  it("offers no push control while push cannot be delivered (docs/mobile-push.md)", async () => {
    mockGet.mockResolvedValue([]);
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Notification settings" }));
    expect(screen.getByText("Tips and reminders")).toBeTruthy();
    for (const label of ["Phone alerts", "Send tips to this phone", "Lock-screen detail"]) expect(screen.queryByText(label)).toBeNull();
  });

  it("keeps the phone's own alert switches in the same row where push is set up", async () => {
    mockPush.offered = true;
    try {
      mockGet.mockResolvedValue([]);
      await render(<NotificationsScreen />);
      expect(screen.queryByText("Phone alerts")).toBeNull();
      await fireEvent.press(await screen.findByRole("button", { name: "Notification settings" }));
      for (const label of ["Phone alerts", "Send tips to this phone", "Lock-screen detail"]) expect(await screen.findByText(label)).toBeTruthy();
    } finally { mockPush.offered = false; }
  });

  it("keeps the settings in one closed row until they are asked for", async () => {
    mockGet.mockResolvedValue([note()]);
    await render(<NotificationsScreen />);
    const row = await screen.findByRole("button", { name: "Notification settings", expanded: false });
    for (const label of ["Tips and reminders", "Fold's friendly notes", "Quiet hours"]) expect(screen.queryByText(label)).toBeNull();
    await fireEvent.press(row);
    for (const label of ["Tips and reminders", "Fold's friendly notes", "Quiet hours"]) expect(screen.getByText(label)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Notification settings", expanded: true }));
    expect(screen.queryByText("Quiet hours")).toBeNull();
  });

  it("lists notifications, marking the unread ones", async () => {
    mockGet.mockResolvedValue([note(), note({ id: "n2", title: "Welcome", body: null, readAt: "2026-11-13T00:00:00Z" })]);
    await render(<NotificationsScreen />);

    expect(await screen.findByText("Budget nearing its limit")).toBeTruthy();
    expect(screen.getByText("Wants has used 80% of its target.")).toBeTruthy();
    expect(screen.getByLabelText("Unread. Budget nearing its limit")).toBeTruthy();
    expect(screen.getByLabelText("Welcome")).toBeTruthy();
    expect(screen.getByText(/^New · /)).toBeTruthy();
  });

  it("opens a transaction notification on that transaction, after marking it read", async () => {
    mockGet.mockResolvedValue([note({ id: "n3", title: "Payment recorded", resourceType: "transaction", resourceId: TX })]);
    await render(<NotificationsScreen />);

    await fireEvent.press(await screen.findByText("Payment recorded"));

    await waitFor(() => expect(mockMarkRead).toHaveBeenCalledWith("n3"));
    expect(router.push).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: TX } });
  });

  it("only marks a notification with no screen of its own as read, and refreshes in place", async () => {
    mockGet.mockResolvedValue([note()]);
    await render(<NotificationsScreen />);
    await screen.findByText("Budget nearing its limit");
    mockGet.mockClear();

    await fireEvent.press(screen.getByText("Budget nearing its limit"));

    await waitFor(() => expect(mockMarkRead).toHaveBeenCalledWith("n1"));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("still opens the screen, and says so, when marking read fails", async () => {
    mockGet.mockResolvedValue([note({ id: "n9", title: "Payment recorded", resourceType: "transaction", resourceId: TX })]);
    mockMarkRead.mockRejectedValue(new Error("offline"));
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByText("Payment recorded"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id: TX } }));
    expect(await screen.findByText(/Couldn't update this notification/)).toBeTruthy();
  });

  it("reports a failed mark-all-read instead of pretending it worked", async () => {
    mockGet.mockResolvedValue([note()]);
    mockMarkAll.mockRejectedValue(new Error("offline"));
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByText("Mark all as read"));
    expect(await screen.findByText(/Couldn't update this notification/)).toBeTruthy();
  });

  it("does not mark an already-read notification again", async () => {
    mockGet.mockResolvedValue([note({ readAt: "2026-11-13T00:00:00Z", resourceType: "transaction", resourceId: TX })]);
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByText("Budget nearing its limit"));
    expect(mockMarkRead).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalled();
  });

  it("will not build a route from a malformed id", async () => {
    mockGet.mockResolvedValue([note({ resourceType: "transaction", resourceId: "../../admin" })]);
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByText("Budget nearing its limit"));
    await waitFor(() => expect(mockMarkRead).toHaveBeenCalled());
    expect(router.push).not.toHaveBeenCalled();
  });

  it("marks everything read, and only offers that when something is unread", async () => {
    mockGet.mockResolvedValue([note()]);
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByText("Mark all as read"));
    await waitFor(() => expect(mockMarkAll).toHaveBeenCalled());
  });

  it("offers no mark-all button when everything is read", async () => {
    mockGet.mockResolvedValue([note({ readAt: "2026-11-13T00:00:00Z" })]);
    await render(<NotificationsScreen />);
    await screen.findByText("Budget nearing its limit");
    expect(screen.queryByText("Mark all as read")).toBeNull();
  });

  it("shows an empty state", async () => {
    mockGet.mockResolvedValue([]);
    await render(<NotificationsScreen />);
    expect(await screen.findByText("Nothing yet")).toBeTruthy();
  });

  it("shows a retry when loading fails", async () => {
    mockGet.mockRejectedValue(new Error("network"));
    await render(<NotificationsScreen />);
    expect(await screen.findByText("Try again")).toBeTruthy();
  });

  it("puts its title in the navigation header (the back arrow is native)", async () => {
    mockGet.mockResolvedValue([]);
    await render(<NotificationsScreen />);
    expect(await screen.findByRole("header", { name: "Notifications" })).toBeTruthy();
  });

  it("shows how many are unread", async () => {
    mockGet.mockResolvedValue([note(), note({ id: "n2", title: "Other" })]);
    await render(<NotificationsScreen />);
    expect(await screen.findByText("2 unread")).toBeTruthy();
  });

  it("folds repeats of the same alert behind Show N earlier", async () => {
    mockGet.mockResolvedValue([
      note({ id: "a", body: "newest" }),
      note({ id: "b", body: "older" }),
      note({ id: "c", body: "oldest", readAt: "2026-11-13T00:00:00Z" }),
    ]);
    await render(<NotificationsScreen />);
    expect(await screen.findByText("newest")).toBeTruthy();
    expect(screen.queryByText("older")).toBeNull();

    await fireEvent.press(screen.getByRole("button", { name: "Show 2 earlier (1 unread)" }));
    expect(screen.getByText("older")).toBeTruthy();
    expect(screen.getByText("oldest")).toBeTruthy();
  });

  it("marks one notification read without opening it", async () => {
    mockGet.mockResolvedValue([note()]);
    await render(<NotificationsScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "Mark read: Budget nearing its limit" }));
    await waitFor(() => expect(mockMarkRead).toHaveBeenCalledWith("n1"));
    expect(router.push).not.toHaveBeenCalled();
  });
});
