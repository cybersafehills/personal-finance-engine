import { getLocale, INTL_TAG } from "@/i18n";

/** A short date in the chosen language; English keeps the phone's own date format. */
export function localDate(iso: string): string {
  const locale = getLocale();
  return new Date(iso).toLocaleDateString(locale === "en" ? undefined : INTL_TAG[locale]);
}
