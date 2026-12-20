// The languages OneLedger can speak. English is the source every other catalog is checked
// against. Kinyarwanda is prepared (its catalog may be partial and falls back to English)
// but is not offered in the language picker until its translation is reviewed.

export const SUPPORTED_LOCALES = ["en", "fr", "rw"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];

/** What the language choices show. Each name is written in its own language. */
export const LOCALE_NAMES: Record<Locale, string> = { en: "English", fr: "Français", rw: "Ikinyarwanda" };

/** The flag shown beside each name. Decorative: the name is what is read aloud. */
export const LOCALE_FLAGS: Record<Locale, string> = { en: "🇺🇸", fr: "🇫🇷", rw: "🇷🇼" };

/**
 * The languages a person can pick today. Add "rw" here once its catalog is complete and
 * reviewed, and once the database accepts it (save_onboarding_profile and
 * save_onboarding_preferences only take 'en' and 'fr').
 */
export const PICKER_LOCALES: readonly Locale[] = ["en", "fr"];

export const DEFAULT_LOCALE: Locale = "en";

/** Anything stored, sent by the server or read from the phone becomes a known language. */
export function normalizeLocale(raw: unknown, fallback: Locale = DEFAULT_LOCALE): Locale {
  if (typeof raw !== "string") return fallback;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (base === "kin") return "rw";
  return (SUPPORTED_LOCALES as readonly string[]).includes(base) ? (base as Locale) : fallback;
}

/** Only a language that can be picked today: Kinyarwanda stays English until it is offered. */
export function pickableLocale(raw: unknown, fallback: Locale = DEFAULT_LOCALE): Locale {
  const locale = normalizeLocale(raw, fallback);
  return PICKER_LOCALES.includes(locale) ? locale : fallback;
}

/** The phone's own language, when it is one we can show; English otherwise. */
export function deviceLocale(): Locale {
  try {
    return pickableLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return DEFAULT_LOCALE;
  }
}

/** The tag for number and date formatting in the chosen language. */
export const INTL_TAG: Record<Locale, string> = { en: "en-GB", fr: "fr-FR", rw: "rw-RW" };
