import { clearTrackingAgreed, loadTrackingAgreed, saveTrackingAgreed } from "../store";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (key: string) => mockStore.get(key) ?? null,
    set: async (key: string, value: string) => { mockStore.set(key, value); },
    remove: async (key: string) => { mockStore.delete(key); },
  },
}));

it("remembers who agreed, and asks another account on the same iPhone again", async () => {
  expect(await loadTrackingAgreed("u1")).toBe(false);
  await saveTrackingAgreed("u1");
  expect(await loadTrackingAgreed("u1")).toBe(true);
  expect(await loadTrackingAgreed("u2")).toBe(false);
  expect(await loadTrackingAgreed(null)).toBe(false);
  await clearTrackingAgreed();
  expect(await loadTrackingAgreed("u1")).toBe(false);
});
