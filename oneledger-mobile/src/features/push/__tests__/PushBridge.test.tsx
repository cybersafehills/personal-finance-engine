import { act, render } from "@testing-library/react-native";
import { PushBridge, resetHandledPushResponse } from "../PushBridge";

const mockPush = jest.fn();
let mockLast: unknown = null;
let mockListener: ((r: unknown) => void) | null = null;
jest.mock("expo-router", () => ({ router: { push: (...a: unknown[]) => mockPush(...a) } }));
jest.mock("../push", () => ({ refreshPushRegistration: jest.fn() }));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  getLastNotificationResponse: () => mockLast,
  clearLastNotificationResponse: jest.fn(),
  addNotificationResponseReceivedListener: (l: (r: unknown) => void) => { mockListener = l; return { remove: jest.fn() }; },
}));


const id = "11111111-2222-3333-4444-555555555555";
const tap = (identifier: string, data: Record<string, unknown>) => ({
  actionIdentifier: "default",
  notification: { request: { identifier, content: { data } } },
});

beforeEach(() => { mockPush.mockReset(); mockLast = null; mockListener = null; resetHandledPushResponse(); });

it("opens the screen for the tap that launched the app", async () => {
  mockLast = tap("n1", { resourceType: "transaction", resourceId: id });
  await render(<PushBridge />);
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/transaction/[id]", params: { id } });
});

it("does not replay the same tap when the signed-in area mounts again (sign-out, sign-in)", async () => {
  mockLast = tap("n1", { resourceType: "transaction", resourceId: id });
  const first = await render(<PushBridge />);
  await act(async () => first.unmount());
  await render(<PushBridge />);
  expect(mockPush).toHaveBeenCalledTimes(1);
});

it("handles a later tap while running, and falls back to the list for a bad payload", async () => {
  await render(<PushBridge />);
  expect(mockListener).not.toBeNull();
  await act(async () => mockListener?.(tap("n2", { resourceType: "transaction", resourceId: "not-a-uuid" })));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/notifications" });
});
