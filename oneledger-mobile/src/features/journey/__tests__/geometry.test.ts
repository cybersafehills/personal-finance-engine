import { nativeActionPath } from "@/features/native-actions/routes";

import { H, N, PY, ROAD, W, layoutFor, mountainAt, skyContours, stars, walkedTo } from "../geometry";
import { CAST, COPY, JOURNEY_STEPS, skiesFor } from "../steps";

test("every step has a sky, a place on the path, Fold and words", () => {
  expect(N).toBe(15);
  expect([skiesFor("night").length, skiesFor("day").length, PY.length, CAST.length, Object.keys(COPY).length]).toEqual([N, N, N, N, N]);
  expect(Object.keys(COPY)).toEqual([...JOURNEY_STEPS]);
});

test("the walk only goes forward, ending near Fold", () => {
  for (let i = 0; i < N; i++) {
    expect(walkedTo(i)).toBeGreaterThan(i * W);
    expect(walkedTo(i)).toBeLessThan((i + 1) * W + 80);
    if (i > 0) expect(walkedTo(i)).toBeGreaterThan(walkedTo(i - 1));
  }
});

test("the drawings contain no broken numbers", () => {
  expect([ROAD, ...skyContours(8, false)].join("")).not.toMatch(/NaN|undefined/);
});

test("by night every step has stars; by day every step has height lines", () => {
  for (let i = 0; i < N; i++) {
    expect(stars(i, true).length).toBeGreaterThan(0);
    expect(skyContours(i, true)).toEqual([]);
    expect(stars(i, false)).toEqual([]);
    expect(skyContours(i, false).length).toBeGreaterThan(0);
  }
});

test("the mountain grows as it gets closer", () => {
  expect(mountainAt(N - 1).scale).toBeCloseTo(1);
  expect(mountainAt(0).scale).toBeLessThan(mountainAt(7).scale);
});

test("a standard phone draws at design size with Fold throughout", () => {
  for (let i = 0; i < N; i++) expect(layoutFor(i, W, H, 1)).toMatchObject({ scale: 1, drop: 0, compact: false, showFold: true });
});

test("a short phone lowers the ground and drops Fold from the lists", () => {
  const list = layoutFor(3, 360, 640, 1);
  expect(list).toMatchObject({ compact: true, showFold: false });
  expect(list.drop).toBeGreaterThan(0);
  expect(layoutFor(9, 360, 640, 1).showFold).toBe(true);
  expect(layoutFor(0, 360, 640, 1).drop).toBeLessThan(list.drop);
});

test("on a short phone the buttons stay below Fold", () => {
  for (const inset of [0, 24]) {
    for (const [i, buttons] of [[0, 112], [10, 112], [12, 112], [11, 66], [7, 66]] as const) {
      const { scale, drop } = layoutFor(i, 360, 640, 1, Math.round, inset);
      const feet = (H - PY[i] - CAST[i][2]) * scale - drop;
      // With a tall system bar there may be nothing left to give; the ground then stays put.
      if (drop > 0) expect(feet).toBeGreaterThanOrEqual(buttons + inset - 1);
    }
  }
});

test("large text drops Fold from the lists only", () => {
  expect(layoutFor(3, W, H, 1.25).showFold).toBe(false);
  expect(layoutFor(8, W, H, 1.25).showFold).toBe(true);
});

test("a very wide screen does not scale the ground past its height", () => {
  expect(layoutFor(0, 900, 900, 1).scale).toBeCloseTo(900 / 700);
});

test("the preview can be opened by link in a development build", () => {
  expect(nativeActionPath("oneledger://journey-preview")).toBe("/journey-preview");
});
