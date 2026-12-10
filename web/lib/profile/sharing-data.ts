import "server-only";

import { supabaseSession } from "../supabase-session-server";
import { isProfilePhotoSharingEnabled } from "../transfer-photos/core";

/** How many payments the caller's photo is currently shared on. 0 when none or unavailable. */
export async function countActiveShares(): Promise<number> {
  if (!isProfilePhotoSharingEnabled(process.env)) return 0;
  const supabase = await supabaseSession();
  const { count, error } = await supabase.from("payment_request_payers")
    .select("id", { count: "exact", head: true })
    .eq("share_photo", true)
    .is("revoked_at", null);
  return error ? 0 : (count ?? 0);
}
