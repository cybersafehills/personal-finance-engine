"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isCreditsEnabled } from "../../../lib/credits/server";
import { supabaseSession } from "../../../lib/supabase-session-server";

// Welcome credits. The database decides everything: whether the offer is on, whether this person
// has a confirmed email or phone, and that it is given once. This only asks.
export async function claimWelcomeCredits(): Promise<void> {
  if (!isCreditsEnabled()) redirect("/settings");
  const session = await supabaseSession();
  const { data, error } = await session.rpc("claim_welcome_credits");
  const reason = error ? "error" : (data as { granted?: boolean; reason?: string } | null)?.granted ? "granted" : String((data as { reason?: string } | null)?.reason ?? "error");
  revalidatePath("/settings/credits");
  redirect(`/settings/credits?welcome=${encodeURIComponent(reason)}`);
}
