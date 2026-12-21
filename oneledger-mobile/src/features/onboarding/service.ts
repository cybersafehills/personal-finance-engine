import { supabase } from "@/api/supabase";
import { planLimitOutcome, planLimitText } from "@/features/plan/limit-message";
import { getMessages } from "@/i18n";
import { activeWorkspace } from "@/features/pay/payment-accounts";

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
  intent: "personal" | "household" | "business" | null;
};

export type SaveResult = { ok: true } | { ok: false; message: string };
const notConnected = (): SaveResult => ({ ok: false, message: getMessages().common.notConnected });

/** Where this person is in the questions; null when it can't be read, which never means "finished". */
export async function loadSetupState(userId: string): Promise<SetupState | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from("profiles")
    .select("first_name, last_name, country_code, preferred_currency, timezone, locale, onboarding_step, onboarding_intent")
    .eq("id", userId)
    // SetupGate does the retrying; the client's own would only add seconds to an offline launch.
    .retry(false)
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
    intent: ["personal", "household", "business"].includes(data.onboarding_intent) ? data.onboarding_intent : null,
  };
}

/** Saving preferences advances to setup; the intent and optional tracking choice still remain. */
export const needsSetup = (state: SetupState | null): boolean => !!state && state.step !== "completed";

async function call(fn: string, args: Record<string, unknown>, failure: string): Promise<SaveResult> {
  if (!supabase) return notConnected();
  const { error } = await supabase.rpc(fn, args);
  return error ? { ok: false, message: failure } : { ok: true };
}

/** Account emails are written in the language on the account's metadata, so keep it current.
 * A failure only leaves the emails in the previous language, so it never fails the save. */
async function saveThenRememberEmailLanguage(saving: Promise<SaveResult>, locale: string): Promise<SaveResult> {
  const result = await saving;
  if (result.ok) {
    try {
      await supabase?.auth.updateUser({ data: { locale: locale.toLowerCase() } });
    } catch {
      // Offline straight after saving: the next save tries again.
    }
  }
  return result;
}

export function saveProfile(input: { firstName: string; lastName: string; countryCode: string; locale: string }): Promise<SaveResult> {
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!firstName || firstName.length > 80) return Promise.resolve({ ok: false, message: getMessages().saving.firstName });
  if (lastName.length > 80) return Promise.resolve({ ok: false, message: getMessages().saving.lastName });
  return saveThenRememberEmailLanguage(call("save_onboarding_profile", { p_first_name: firstName, p_last_name: lastName || null, p_country_code: input.countryCode.toUpperCase(), p_locale: input.locale.toLowerCase() }, getMessages().saving.profile), input.locale);
}

/** The optional contact number. The person can only write their own profile row. */
export async function saveContactPhone(phone: string): Promise<SaveResult> {
  const failed: SaveResult = { ok: false, message: getMessages().saving.number };
  if (!supabase) return notConnected();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failed;
  const { data, error } = await supabase.from("profiles").update({ contact_phone: phone }).eq("id", user.id).select("id");
  return error || !data?.length ? failed : { ok: true };
}

export const savePreferences = (input: { currency: string; timezone: string; locale: string }): Promise<SaveResult> =>
  saveThenRememberEmailLanguage(call("save_onboarding_preferences", { p_preferred_currency: input.currency.toUpperCase(), p_timezone: input.timezone, p_locale: input.locale.toLowerCase() }, getMessages().saving.preferences), input.locale);

export const saveIntent = (intent: string): Promise<SaveResult> => call("set_onboarding_intent", { p_intent: intent }, getMessages().saving.intent);

export const completeSetup = (): Promise<SaveResult> => call("complete_profile_onboarding", {}, getMessages().saving.finish);

/** The kinds of account the web's setup offers (the database accepts these). */
export const ACCOUNT_PROVIDERS = [
  { value: "mtn_momo", label: "MTN MoMo", name: "MTN MoMo (Primary)" },
  { value: "airtel_money", label: "Airtel Money", name: "Airtel Money (Primary)" },
  { value: "bank", label: "Bank", name: "Bank account" },
  { value: "other", label: "Other", name: "My account" },
] as const;

/** Whether tracking has a supported MTN MoMo account; null means the check failed. */
export async function hasAccount(): Promise<boolean | null> {
  if (!supabase) return null;
  try {
    const { workspaceId } = await activeWorkspace();
    const { count, error } = await supabase.from("accounts").select("id", { count: "exact", head: true }).eq("workspace_id", workspaceId).eq("is_active", true).is("archived_at", null).eq("provider", "mtn_momo").eq("currency", "RWF");
    return error ? null : (count ?? 0) > 0;
  } catch {
    return null;
  }
}

/** Adds the first account, the same insert the web's setup makes. */
export async function createFirstAccount(input: { name: string; provider: string; currency: string }): Promise<SaveResult> {
  if (!supabase) return notConnected();
  const name = input.name.trim();
  const currency = input.currency.trim().toUpperCase();
  if (!name) return { ok: false, message: getMessages().saving.accountName };
  if (!ACCOUNT_PROVIDERS.some((p) => p.value === input.provider)) return { ok: false, message: getMessages().saving.accountKind };
  if (currency.length !== 3) return { ok: false, message: getMessages().saving.currency };
  try {
    const { workspaceId } = await activeWorkspace();
    const { error } = await supabase.from("accounts").insert({ workspace_id: workspaceId, name, provider: input.provider, currency });
    return error ? { ok: false, message: planLimitOutcome(error) ? planLimitText(planLimitOutcome(error)!.error) : getMessages().saving.account } : { ok: true };
  } catch {
    return { ok: false, message: getMessages().saving.account };
  }
}
