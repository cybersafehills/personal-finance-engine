import en from "../messages/en";
import fr from "../messages/fr";
import { getLocale, getMessages, messagesFor, normalizeLocale, pickableLocale, PICKER_LOCALES, resetLocaleForTests, setLocale, subscribeLocale } from "..";

/** Every path to a word or a function, so two catalogs can be compared key for key. */
function paths(value: unknown, prefix = ""): string[] {
  if (typeof value === "string" || typeof value === "function" || Array.isArray(value)) return [prefix];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => paths(v, prefix ? `${prefix}.${k}` : k));
}

describe("languages", () => {
  it("reads stored, server and phone values as a known language", () => {
    expect(normalizeLocale("fr-RW")).toBe("fr");
    expect(normalizeLocale("FR")).toBe("fr");
    expect(normalizeLocale("kin")).toBe("rw");
    expect(normalizeLocale("de")).toBe("en");
    expect(normalizeLocale(null)).toBe("en");
  });

  it("offers English and French; Kinyarwanda is prepared but stays English until it is offered", () => {
    expect(PICKER_LOCALES).toEqual(["en", "fr"]);
    expect(pickableLocale("rw")).toBe("en");
    setLocale("rw", { persist: false });
    expect(getLocale()).toBe("en");
  });

  it("has every English word in French, and no extra ones", () => {
    expect(paths(fr).sort()).toEqual(paths(en).sort());
    expect(fr.plans.benefits.personal).toHaveLength(en.plans.benefits.personal.length);
    expect(fr.plans.benefits.business).toHaveLength(en.plans.benefits.business.length);
  });

  it("shows English wherever the Kinyarwanda catalog has no word yet", () => {
    expect(messagesFor("rw").steps.welcome.title).toBe(en.steps.welcome.title);
  });

  it("applies a choice at once and tells the screens", () => {
    const heard = jest.fn();
    const stop = subscribeLocale(heard);
    setLocale("fr", { persist: false });
    expect(getLocale()).toBe("fr");
    expect(getMessages().steps.welcome.cta).toBe(fr.steps.welcome.cta);
    expect(heard).toHaveBeenCalledTimes(1);
    stop();
    resetLocaleForTests();
    expect(getMessages().common.back).toBe("Back");
  });
});
