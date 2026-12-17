import { act, renderHook, waitFor } from "@testing-library/react-native";

import { JOURNEY_LOOK_KEY, journeyInk, resetJourneyLookForTests, setJourneyLook, useJourneyLook } from "../look";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: {
    get: async (k: string) => mockStore.get(k) ?? null,
    set: async (k: string, v: string) => { mockStore.set(k, v); },
    remove: async (k: string) => { mockStore.delete(k); },
  },
}));

beforeEach(() => {
  mockStore.clear();
  resetJourneyLookForTests();
});

test("night unless the person chose day", async () => {
  const { result } = await renderHook(() => useJourneyLook());
  expect(result.current).toBe("night");
});

test("a saved choice is used on this phone", async () => {
  mockStore.set(JOURNEY_LOOK_KEY, "day");
  const { result } = await renderHook(() => useJourneyLook());
  await waitFor(() => expect(result.current).toBe("day"));
});

test("switching is kept, and wins over a slower read of the old choice", async () => {
  mockStore.set(JOURNEY_LOOK_KEY, "night");
  const { result } = await renderHook(() => useJourneyLook());
  await act(async () => setJourneyLook("day"));
  expect(result.current).toBe("day");
  await waitFor(() => expect(mockStore.get(JOURNEY_LOOK_KEY)).toBe("day"));
});

test("text on the sky is cream by night and olive by day", () => {
  expect(journeyInk("night").ink).toBe("#faf7ef");
  expect(journeyInk("day").ink).toBe("#2a3611");
});
