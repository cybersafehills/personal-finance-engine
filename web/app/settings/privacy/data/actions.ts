"use server";

import { revalidatePath } from "next/cache";
import { supabaseSession } from "../../../../lib/supabase-session-server";
import { assembleAccountDataExport } from "../../../../lib/account-data";
import { isAccountDeletionEnabled } from "../../../../lib/account-deletion";
import { cancelDeletion, scheduleDeletion } from "../../../../lib/account/deletion-core";

export type DataActionResult = { ok: true } | { ok: false; error: string };

export async function exportMyData(): Promise<
  { ok: true; filename: string; json: string } | { ok: false; error: string }
> {
  let bundle;
  try {
    bundle = await assembleAccountDataExport();
  } catch (error) {
    console.error("exportMyData failed:", (error as Error).message);
    return { ok: false, error: "We couldn't build the export. Please try again." };
  }
  if (!bundle) return { ok: false, error: "Not signed in." };
  const stamp = new Date().toISOString().slice(0, 10);
  return {
    ok: true,
    filename: `oneledger-data-export-${stamp}.json`,
    json: JSON.stringify(bundle, null, 2),
  };
}

export async function requestAccountDeletion(
  reason: string,
): Promise<DataActionResult> {
  if (!isAccountDeletionEnabled()) {
    return { ok: false, error: "Account deletion isn't available yet." };
  }
  const supabase = await supabaseSession();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const outcome = await scheduleDeletion(supabase, reason);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  revalidatePath("/settings/privacy/data");
  return { ok: true };
}

export async function cancelAccountDeletion(): Promise<DataActionResult> {
  const supabase = await supabaseSession();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Not signed in." };

  const outcome = await cancelDeletion(supabase);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  revalidatePath("/settings/privacy/data");
  return { ok: true };
}
