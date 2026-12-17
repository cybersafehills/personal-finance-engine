import { supabase } from "@/api/supabase";
import { COUNTRIES, CURRENCIES, LOCALES, TIMEZONES } from "@/features/onboarding/options";
import { savePreferences, type SaveResult } from "@/features/onboarding/service";

// Country, currency, time zone and language, changed after sign-up. The same values the
// sign-up questions and the website's "Profile & region" page save.

export type Region = { country: string; currency: string; timezone: string; locale: string };
export type RegionField = keyof Region;

type Choice = { value: string; label: string };
const CHOICES: Record<RegionField, readonly Choice[]> = {
  country: COUNTRIES,
  currency: CURRENCIES.map((value) => ({ value, label: value })),
  timezone: TIMEZONES,
  locale: LOCALES,
};

/** The list for one field; a saved value that isn't on it stays visible rather than looking unset. */
export function regionChoices(field: RegionField, saved: string): readonly Choice[] {
  const list = CHOICES[field];
  return !saved || list.some((c) => c.value === saved) ? list : [{ value: saved, label: saved }, ...list];
}

export const regionLabel = (field: RegionField, value: string): string =>
  CHOICES[field].find((c) => c.value === value)?.label ?? (value || "Not set");

const FAILED: SaveResult = { ok: false, message: "Could not save your preferences. Check your connection and try again." };

/** Saves only the person's own profile. Safe to repeat: trying again after a failure finishes the job. */
export async function saveRegion(userId: string, next: Region, saved: Region): Promise<SaveResult> {
  if (!supabase) return { ok: false, message: "This build isn't connected to OneLedger yet." };
  try {
    if (next.country !== saved.country) {
      // The country alone, so a name changed elsewhere meanwhile is never overwritten.
      const { data, error } = await supabase.from("profiles").update({ country_code: next.country }).eq("id", userId).select("id");
      if (error || !data?.length) return FAILED;
    }
    if (next.currency !== saved.currency || next.timezone !== saved.timezone || next.locale !== saved.locale) {
      // This also keeps the personal Space on the same currency and time zone.
      const result = await savePreferences({ currency: next.currency, timezone: next.timezone, locale: next.locale });
      if (!result.ok) return FAILED;
    }
    return { ok: true };
  } catch {
    return FAILED;
  }
}
