import { setLocale, resetLocaleForTests } from "@/i18n/store";

import { guideDefinitions } from "../definitions";

afterEach(() => resetLocaleForTests());

it("builds the guides in French and keeps ids, anchors and groups", () => {
  const english = guideDefinitions(false);
  setLocale("fr", { persist: false });
  const french = guideDefinitions(false);
  expect(french.map(g => g.id)).toEqual(english.map(g => g.id));
  expect(french.map(g => g.group)).toEqual(english.map(g => g.group));
  expect(french.flatMap(g => g.steps.map(s => s.anchor))).toEqual(english.flatMap(g => g.steps.map(s => s.anchor)));
  expect(french[0].title).not.toBe(english[0].title);
  expect(french.every(g => g.steps.every(s => s.title && s.body))).toBe(true);
});
