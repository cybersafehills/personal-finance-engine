import { supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";

/** Optional; null when not answered. It only picks presets, such as the automatic avatar. */
export type Gender = "male" | "female";

export const parseGender = (value: unknown): Gender | null => (value === "male" || value === "female" ? value : null);

/**
 * Read on its own, never with the rest of the profile: a server without the column yet must
 * not stop the profile or setup from loading.
 */
export async function loadGender(userId: string): Promise<Gender | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from("profiles").select("gender").eq("id", userId).maybeSingle();
    return error ? null : parseGender((data as { gender?: unknown } | null)?.gender);
  } catch {
    return null;
  }
}

/** Throws a sentence the person can read when it could not be saved. */
export async function saveGender(userId: string, gender: Gender | null): Promise<void> {
  const failed = getMessages().account.profile.genderFailed;
  if (!supabase) throw new Error(failed);
  const { data, error } = await supabase.from("profiles").update({ gender }).eq("id", userId).select("id");
  if (error || !data?.length) throw new Error(failed);
}
