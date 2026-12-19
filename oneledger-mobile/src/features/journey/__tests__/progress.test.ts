import { AFTER_INTRO_STEPS, QUESTION_COUNT, journeyProgress } from "../progress";
import { JOURNEY_STEPS } from "../steps";

test("the journey reads as five questions, then eight steps", () => {
  expect([QUESTION_COUNT, AFTER_INTRO_STEPS]).toEqual([5, 8]);
});

test("welcome and the example show no count, and the bar runs through the introduction", () => {
  expect(journeyProgress(0)).toEqual({ count: null, label: "Getting started", done: 0 });
  expect(journeyProgress(1).count).toBeNull();
  expect(journeyProgress(1).done).toBeCloseTo(1 / 6);
  expect(journeyProgress(2)).toEqual({ count: "Question 1 of 5", label: "Question 1 of 5", done: 2 / 6 });
  expect(journeyProgress(6)).toEqual({ count: "Question 5 of 5", label: "Question 5 of 5", done: 1 });
});

test("after the introduction the count and bar start again", () => {
  const account = JOURNEY_STEPS.indexOf("account");
  expect(journeyProgress(account)).toEqual({ count: "Step 1 of 8", label: "Step 1 of 8", done: 0 });
  expect(journeyProgress(JOURNEY_STEPS.indexOf("preferences")).count).toBe("Step 5 of 8");
  expect(journeyProgress(JOURNEY_STEPS.indexOf("plans"))).toEqual({ count: "Step 8 of 8", label: "Step 8 of 8", done: 1 });
});

test("never counts past the ends", () => {
  expect(journeyProgress(-3).label).toBe("Getting started");
  expect(journeyProgress(99).count).toBe("Step 8 of 8");
});
