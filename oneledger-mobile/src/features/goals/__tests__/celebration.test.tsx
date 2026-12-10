import { renderHook, waitFor } from "@testing-library/react-native";

import { celebratedKey, useGoalCelebration } from "../useGoalCelebration";

const mockStore = new Map<string, string>();
jest.mock("@/lib/device-store", () => ({
  deviceStore: { get: async (k: string) => mockStore.get(k) ?? null, set: async (k: string, v: string) => void mockStore.set(k, v) },
}));
jest.mock("@/motion/haptics", () => ({ haptic: jest.fn() }));

beforeEach(() => mockStore.clear());

const open = (goalId: string, reached: boolean) =>
  renderHook((p: { reached: boolean }) => useGoalCelebration(goalId, p.reached), { initialProps: { reached } });

it("says nothing about a goal that was already reached when the screen opened", async () => {
  const { result } = await open("g1", true);
  expect(result.current).toBe(0);
  expect(mockStore.size).toBe(0);
});

it("celebrates reaching a goal once, even after the screen is reopened", async () => {
  const first = await open("g2", false);
  await first.rerender({ reached: true });
  await waitFor(() => expect(first.result.current).toBe(1));
  expect(mockStore.get(celebratedKey("g2"))).toBe("1");
  const again = await open("g2", false);
  await again.rerender({ reached: true });
  expect(again.result.current).toBe(0);
});
