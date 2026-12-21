import assert from "node:assert/strict";
import test from "node:test";
import * as flow from "../../../web/shared/growth-flow.ts";
import { OPTION_LABEL, QUESTION_LABEL, SKIP_SCREEN_LABEL, optionLabel, peopleText, shareText, skipScreenLabel, type AnswerQuestion } from "./onboarding-answers.ts";

const SOURCES: Record<AnswerQuestion, readonly { id: string; label: string }[]> = {
  intent: flow.INTENT_OPTIONS, challenges: flow.CHALLENGE_OPTIONS, goals: flow.GOAL_OPTIONS, habits: flow.HABIT_OPTIONS, providers: flow.PROVIDER_OPTIONS,
};

test("the console names every answer exactly as the app does", () => {
  for (const [question, options] of Object.entries(SOURCES) as [AnswerQuestion, readonly { id: string; label: string }[]][]) {
    assert.deepEqual(OPTION_LABEL[question], Object.fromEntries(options.map((o) => [o.id, o.label])), question);
    assert.equal(QUESTION_LABEL[question], flow.STEPS.find((s) => s.id === question)!.title);
  }
});

test("hidden counts read as fewer than three, never as a number", () => {
  assert.equal(peopleText(null, 3), "Fewer than 3");
  assert.equal(peopleText(12, 3), "12");
  assert.equal(shareText(null), "–");
  assert.equal(shareText(0.4286), "43%");
  assert.equal(optionLabel("goals", "unknown_id"), "unknown_id");
});

test("every screen a skip can come from has a plain name", () => {
  assert.deepEqual(Object.keys(SKIP_SCREEN_LABEL), ["welcome", "value"]);
  assert.equal(skipScreenLabel("value"), "The example (a message becomes a record)");
  assert.equal(skipScreenLabel("somewhere_new"), "somewhere_new");
});
