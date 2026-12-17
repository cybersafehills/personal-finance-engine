import { act, renderHook } from "@testing-library/react-native";

import { journeyInk, lookAt, resetJourneyLookForTests, setJourneyLook, tickJourneyLookForTests, useJourneyLook } from "../look";

const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m);
let clock = at(12);

beforeEach(() => {
  clock = at(12);
  resetJourneyLookForTests(() => clock);
});

test("the clock decides: day from 06:00 to 17:59, night from 18:00 to 05:59", () => {
  expect(lookAt(at(5, 59))).toBe("night");
  expect(lookAt(at(6, 0))).toBe("day");
  expect(lookAt(at(12))).toBe("day");
  expect(lookAt(at(17, 59))).toBe("day");
  expect(lookAt(at(18, 0))).toBe("night");
  expect(lookAt(at(0, 0))).toBe("night");
});

test("the screen shows the clock's look", async () => {
  const { result } = await renderHook(() => useJourneyLook());
  expect(result.current).toBe("day");
  clock = at(21);
  resetJourneyLookForTests(() => clock);
  const evening = await renderHook(() => useJourneyLook());
  expect(evening.result.current).toBe("night");
});

test("it turns to night by itself at six in the evening", async () => {
  clock = at(17, 59);
  resetJourneyLookForTests(() => clock);
  const { result } = await renderHook(() => useJourneyLook());
  expect(result.current).toBe("day");
  clock = at(18, 0);
  await act(async () => tickJourneyLookForTests());
  expect(result.current).toBe("night");
});

test("the switch flips it until the clock next turns over", async () => {
  clock = at(20);
  resetJourneyLookForTests(() => clock);
  const { result } = await renderHook(() => useJourneyLook());
  expect(result.current).toBe("night");
  await act(async () => setJourneyLook("day"));
  expect(result.current).toBe("day");
  clock = at(23);
  await act(async () => tickJourneyLookForTests());
  expect(result.current).toBe("day");
  // Morning: the clock's look is day anyway; at evening the tap is long gone.
  clock = at(6);
  await act(async () => tickJourneyLookForTests());
  clock = at(18);
  await act(async () => tickJourneyLookForTests());
  expect(result.current).toBe("night");
});

test("flipping back to the clock's look clears the tap", async () => {
  const { result } = await renderHook(() => useJourneyLook());
  await act(async () => setJourneyLook("night"));
  await act(async () => setJourneyLook("day"));
  expect(result.current).toBe("day");
  clock = at(18);
  await act(async () => tickJourneyLookForTests());
  expect(result.current).toBe("night");
});

test("text on the sky is cream by night and olive by day", () => {
  expect(journeyInk("night").ink).toBe("#faf7ef");
  expect(journeyInk("day").ink).toBe("#2a3611");
});
