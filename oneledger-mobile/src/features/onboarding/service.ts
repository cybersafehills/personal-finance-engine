import { supabase } from "@/api/supabase";

// The account questions, saved with the same database functions the web's setup uses
// (they run as the signed-in person and accept only the values in ./options).

export type SetupStep = "profile" | "preferences" | "setup" | "completed";

export type SetupState = {
  step: SetupStep;
  firstName: string;
  lastName: string;
  countryCode: string;
  currency: string | null;
  timezone: string | null;
  locale: string | null;
};

export type SaveResult = { ok: true } | { ok: false; message: string };
const NOT_CONNECTED: SaveResult = { ok: false, message: "This build isn't connected to OneLedger yet." };

/** Where this person is in the questions; null when it can't be read. */
export async function loadSetupState(userId: string): Promise<SetupState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, country_code, preferred_currency, timezone, locale, onboarding_step")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return {
    step: data.onboarding_step as SetupStep,
    firstName: data.first_name ?? "",
    lastName: data.last_name ?? "",
    countryCode: data.country_code ?? "RW",
    currency: data.preferred_currency ?? null,
    timezone: data.timezone ?? null,
    locale: data.locale ?? null,
  };
}

/** The questions are still open while the profile or preferences step has not been saved. */
export const needsSetup = (state: SetupState | null): boolean => state?.step === "profile" || state?.step === "preferences";

async function call(fn: string, args: Record<string, unknown>, failure: string): Promise<SaveResult> {
  if (!supabase) return NOT_CONNECTED;
  const { error } = await supabase.rpc(fn, args);
  return error ? { ok: false, message: failure } : { ok: true };
}

export function saveProfile(input: { firstName: string; lastName: string; countryCode: string; locale: string }): Promise<SaveResult> {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || firstName.length > 80) return Promise.resolve({ ok: false, message: "Enter a first name of 80 characters or fewer." });
  if (lastName.length > 80) return Promise.resolve({ ok: false, message: "Last name must be 80 characters or fewer." });
  return call("save_onboarding_profile", { p_first_name: firstName, p_last_name: lastName || null, p_country_code: input.countryCode.toUpperCase(), p_locale: input.locale.toLowerCase() }, "Could not save your profile. Try again.");
}

export const savePreferences = (input: { currency: string; timezone: string; locale: string }): Promise<SaveResult> =>
  call("save_onboarding_preferences", { p_preferred_currency: input.currency.toUpperCase(), p_timezone: input.timezone, p_locale: input.locale.toLowerCase() }, "Could not save your preferences. Try again.");

export const saveIntent = (intent: string): Promise<SaveResult> => call("set_onboarding_intent", { p_intent: intent }, "Could not save your choice. Try again.");

export const completeSetup = (): Promise<SaveResult> => call("complete_profile_onboarding", {}, "Could not finish setup. Try again.");
