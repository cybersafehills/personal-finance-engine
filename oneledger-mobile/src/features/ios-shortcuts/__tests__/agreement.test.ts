import { clearTrackingAgreed, loadTrackingAgreed, saveTrackingAgreed } from "../store";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (key: string) => mockStore.get(key) ?? null,
    set: async (key: string, value: string) => { mockStore.set(key, value); },
    remove: async (key: string) => { mockStore.delete(key); },
  },
}));

it("asks again once the Shortcut also sends who a message came from", async () => {
  await saveTrackingAgreed("u1");
  process.env.EXPO_PUBLIC_SHORTCUT_3_3 = "true";
  try {
    await jest.isolateModulesAsync(async () => {
      const newer = jest.requireActual("../store") as typeof import("../store");
      expect(await newer.loadTrackingAgreed("u1")).toBe(false);
      await newer.saveTrackingAgreed("u1");
      expect(await newer.loadTrackingAgreed("u1")).toBe(true);
    });
  } finally {
    delete process.env.EXPO_PUBLIC_SHORTCUT_3_3;
    mockStore.clear();
  }
});

it("remembers who agreed, and asks another account on the same iPhone again", async () => {
  expect(await loadTrackingAgreed("u1")).toBe(false);
  await saveTrackingAgreed("u1");
  expect(await loadTrackingAgreed("u1")).toBe(true);
  expect(await loadTrackingAgreed("u2")).toBe(false);
  expect(await loadTrackingAgreed(null)).toBe(false);
  await clearTrackingAgreed();
  expect(await loadTrackingAgreed("u1")).toBe(false);
});
