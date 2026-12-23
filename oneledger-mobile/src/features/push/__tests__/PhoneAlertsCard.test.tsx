import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { PhoneAlertsCard } from "../PhoneAlertsCard";

const mockOffer = jest.fn();
const mockEnable = jest.fn();
const build = { push: true };
const mockStore = new Map<string, string>();
jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/features/auth/SessionProvider", () => ({ useSession: () => ({ session: { user: { id: "u1" } } }), useSessionUserId: () => "u1" }));
jest.mock("@/lib/device-store", () => ({ deviceStore: {
  get: async (key: string) => mockStore.get(key) ?? null,
  set: async (key: string, value: string) => { mockStore.set(key, value); },
} }));
jest.mock("../push", () => ({
  get pushOffered() { return build.push; },
  shouldOfferPush: () => mockOffer(),
  enablePush: () => mockEnable(),
}));

const TITLE = "Turn on phone alerts?";
const turnOn = () => screen.getByRole("button", { name: "Turn on" });
const settle = () => act(async () => {});
beforeEach(() => {
  build.push = true;
  mockStore.clear();
  mockOffer.mockReset().mockResolvedValue(true);
  mockEnable.mockReset().mockResolvedValue({ ok: true });
});

it("asks, and leaves the phone's own question until Turn on", async () => {
  await render(<PhoneAlertsCard />);
  expect(await screen.findByText(TITLE)).toBeTruthy();
  expect(mockEnable).not.toHaveBeenCalled();
});

it("turns alerts on and never asks again", async () => {
  const first = await render(<PhoneAlertsCard />);
  await screen.findByText(TITLE);
  await fireEvent.press(turnOn());
  await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
  expect(mockEnable).toHaveBeenCalledTimes(1);
  await first.unmount();
  await render(<PhoneAlertsCard />);
  await settle();
  expect(screen.queryByText(TITLE)).toBeNull();
});

it("closes without asking the phone, and stays closed", async () => {
  const first = await render(<PhoneAlertsCard />);
  await screen.findByText(TITLE);
  await fireEvent.press(screen.getByRole("button", { name: "Dismiss phone alerts" }));
  expect(screen.queryByText(TITLE)).toBeNull();
  expect(mockEnable).not.toHaveBeenCalled();
  await first.unmount();
  await render(<PhoneAlertsCard />);
  await settle();
  expect(screen.queryByText(TITLE)).toBeNull();
});

it("explains a failure and can be tried again", async () => {
  mockEnable.mockResolvedValueOnce({ ok: false, message: "Couldn't turn notifications on. Try again." });
  await render(<PhoneAlertsCard />);
  await screen.findByText(TITLE);
  await fireEvent.press(turnOn());
  expect(await screen.findByText("Couldn't turn notifications on. Try again.")).toBeTruthy();
  await fireEvent.press(turnOn());
  await waitFor(() => expect(screen.queryByText(TITLE)).toBeNull());
});

it("shows nothing when there is nothing to ask, or the build has no push", async () => {
  mockOffer.mockResolvedValue(false);
  const first = await render(<PhoneAlertsCard />);
  await settle();
  expect(screen.queryByText(TITLE)).toBeNull();
  await first.unmount();
  build.push = false;
  mockOffer.mockReset().mockResolvedValue(true);
  await render(<PhoneAlertsCard />);
  await settle();
  expect(screen.queryByText(TITLE)).toBeNull();
  expect(mockOffer).not.toHaveBeenCalled();
});
