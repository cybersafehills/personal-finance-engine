"use server";

import { revalidatePath } from "next/cache";
import { isProfilePhotoSharingEnabled } from "../../../lib/transfer-photos/core";
import { supabaseSession } from "../../../lib/supabase-session-server";

// Profile -> "Stop showing my photo on past payments". The database function
// revokes every grant the caller made; new payments still ask each time.

export type StopSharingResult = { ok: true } | { ok: false; error: string };

export async function stopSharingPhotosAction(): Promise<StopSharingResult> {
  if (!isProfilePhotoSharingEnabled(process.env)) {
    return { ok: false, error: "Photo sharing isn't available." };
  }
  const supabase = await supabaseSession();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Sign in again to continue." };
  const { error } = await supabase.rpc("revoke_my_shared_photos");
  if (error) {
    return { ok: false, error: "Couldn't stop sharing. Check your connection and try again." };
  }
  revalidatePath("/settings/profile");
  return { ok: true };
}
