import { render, screen } from "@testing-library/react-native";

import NotificationsScreen from "@/app/(app)/notifications";
import { setLocale, resetLocaleForTests } from "@/i18n/store";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/push/push", () => ({
  pushOffered: false,
  pushSupported: true,
  isPushEnabled: async () => false,
  enablePush: jest.fn(),
  turnOffPush: jest.fn(),
}));
jest.mock("@/features/notifications/queries", () => ({
  MARK_READ_FAILED: "x",
  getNotifications: async () => [],
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
}));

beforeEach(() => resetRouterMock());
afterEach(() => resetLocaleForTests());

it("shows the notifications screen in French", async () => {
  setLocale("fr", { persist: false });
  await render(<NotificationsScreen />);
  expect(await screen.findByText("Notifications")).toBeTruthy();
  expect(screen.queryByText("Tips and reminders")).toBeNull();
});
