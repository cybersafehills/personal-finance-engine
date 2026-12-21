import en from "../messages/en";
import fr from "../messages/fr";

// The type check only asks that French has every key; this catches English left in it.
test("the onboarding polish words are translated, not copied", () => {
  const pairs = (m: typeof en) => [
    m.common.confirmPassword, m.common.confirmPasswordPlaceholder, m.common.showConfirmPassword, m.common.hideConfirmPassword,
    m.frame.gettingStarted, m.frame.step(1, 8), m.frame.required, m.frame.requiredSpoken, m.frame.skipToSignUp, m.frame.skipToSignUpHint,
    m.questions.skipQuestion, m.questions.time, m.questions.intentHint, m.questions.choiceLimit(3), m.questions.chooseUpTo(3),
    m.questions.chooseUpToSkippable(3), m.questions.chooseAnySkippable, m.signUp.subNoAnswers, m.signUp.hint, m.verify.hint,
    m.registration.passwordsDiffer, m.setup.nameHint, m.setup.leaveTitle, m.setup.leaveMessage, m.setup.stay, m.setup.leave,
    m.steps.value.cta, m.steps.challenges.sub, m.steps.goals.sub, m.steps.habits.sub,
    ...Object.values(m.plainSignUp),
  ];
  const english = pairs(en);
  pairs(fr).forEach((words, i) => expect(words).not.toBe(english[i]));
});
