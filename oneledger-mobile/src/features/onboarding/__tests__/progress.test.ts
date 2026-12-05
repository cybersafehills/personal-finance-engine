import { initialSetupStep } from "../progress";
import { needsSetup, type SetupState } from "../service";

jest.mock("@/api/supabase", () => ({ supabase: null }));
const saved: SetupState = { step: "setup", firstName: "Cielo", lastName: "", countryCode: "RW", currency: "RWF", timezone: "Africa/Kigali", locale: "en", intent: null };

it("keeps unfinished setup required after preferences, while completed and unknown states stay accessible", () => {
  expect(needsSetup(saved)).toBe(true);
  expect(needsSetup({ ...saved, step: "completed" })).toBe(false);
  expect(needsSetup(null)).toBe(false);
});

it("resumes the first unanswered question and preserves a saved intent", () => {
  expect(initialSetupStep({ ...saved, step: "profile" }, true)).toBe("profile");
  expect(initialSetupStep({ ...saved, step: "preferences" }, true)).toBe("preferences");
  expect(initialSetupStep(saved, true)).toBe("intent");
  expect(initialSetupStep({ ...saved, intent: "household" }, true)).toBe("tracking");
  expect(initialSetupStep({ ...saved, intent: "household" }, false)).toBe("intent");
});
