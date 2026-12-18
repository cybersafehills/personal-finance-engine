import { assertEquals } from "jsr:@std/assert@1";
import { MAX_CHOICES, STEPS, atChoiceLimit, resumeStep, sanitizeAnswers, toggleChoice } from "./growth-flow.ts";

const step = (id: string) => STEPS.find((s) => s.id === id)!;

Deno.test("challenges, goals and habits take at most three answers; providers stay open", () => {
  assertEquals(MAX_CHOICES, 3);
  for (const id of ["challenges", "goals", "habits"]) assertEquals(step(id).maxChoices, 3);
  assertEquals(step("providers").maxChoices, undefined);
});

Deno.test("a fourth choice is ignored, and removing one makes room again", () => {
  const goals = step("goals");
  const three = ["save_more", "spend_intentionally", "prepare_future"];
  assertEquals(atChoiceLimit(goals, three), true);
  assertEquals(toggleChoice(goals, three, "organise_accounts"), three);
  assertEquals(toggleChoice(goals, three, "save_more"), ["spend_intentionally", "prepare_future"]);
  assertEquals(toggleChoice(goals, ["save_more"], "prepare_future"), ["save_more", "prepare_future"]);
});

Deno.test("providers have no limit and a single choice replaces", () => {
  const providers = step("providers");
  const four = ["mtn_momo", "airtel_money", "bank", "cash"];
  assertEquals(atChoiceLimit(providers, four), false);
  assertEquals(toggleChoice(providers, four, "other"), [...four, "other"]);
  assertEquals(toggleChoice(step("intent"), ["household"], "business"), ["business"]);
});

Deno.test("older answers over the limit keep their first three", () => {
  const answers = sanitizeAnswers({
    challenges: ["where_money_goes", "momo_tracking", "multiple_accounts", "stay_in_budget"],
    providers: ["mtn_momo", "airtel_money", "bank", "cash", "other"],
  });
  assertEquals(answers.challenges, ["where_money_goes", "momo_tracking", "multiple_accounts"]);
  assertEquals(answers.providers?.length, 5);
});

Deno.test("after Skip to sign-up, a missing intent no longer sends anyone back to it", () => {
  const out = { signedIn: false };
  assertEquals(resumeStep("account", {}, out), "intent");
  assertEquals(resumeStep("account", {}, { ...out, introSkipped: true }), "account");
  assertEquals(resumeStep("verify", { goals: ["save_more"] }, { ...out, introSkipped: true }), "verify");
  // Signed in, the account steps are gone: the first step after the questions.
  assertEquals(resumeStep("account", {}, { signedIn: true, introSkipped: true }), "welcome");
});
