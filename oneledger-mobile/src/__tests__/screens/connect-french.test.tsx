import { render, screen } from "@testing-library/react-native";

import Connect from "@/app/(app)/connect";
import { IOS_TROUBLESHOOTING } from "@/features/ios-shortcuts/ios-health";
import { setLocale } from "@/i18n/store";
import { resetRouterMock } from "@/test/router-mock";

jest.mock("expo-router", () => jest.requireActual("@/test/router-mock"));
jest.mock("@/lib/device-store", () => ({ deviceStore: { get: async () => null, set: async () => undefined, remove: async () => undefined } }));
jest.mock("@/features/capture/capture", () => ({
  captureIsDemo: false,
  captureSupported: true,
  getCaptureHealth: async () => ({ state: "setup_required", paired: false, notificationAccessGranted: false }),
}));
jest.mock("@/features/pairing/pairing", () => ({ listPairableAccounts: async () => ({ ok: true, accounts: [] }) }));

beforeEach(() => {
  resetRouterMock();
  setLocale("fr", { persist: false });
});
afterEach(() => setLocale("en", { persist: false }));

it("shows Automatic Tracking setup in French", async () => {
  await render(<Connect />);
  expect(await screen.findByText("Ce qui est lu")).toBeTruthy();
  expect(screen.getByText("Ce que lit OneLedger")).toBeTruthy();
  expect(screen.getByRole("button", { name: "J’accepte, continuer" })).toBeTruthy();
});

it("words shared lists in the language chosen when they are read", () => {
  expect(IOS_TROUBLESHOOTING[0].problem).toBe("La vérification ne trouve pas le raccourci");
  setLocale("en", { persist: false });
  expect(IOS_TROUBLESHOOTING[0].problem).toBe("The check says the shortcut can't be found");
});
