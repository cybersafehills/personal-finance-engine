import { createClient } from "@supabase/supabase-js";

import { resolveLocalSupabaseCredentials } from "../local-supabase";
import { assertNotProductionSupabaseUrl } from "../production-guard";
import { E2E_USER } from "../test-users";

// Shared set-up for guide storyboards: the fixed e2e user on the
// disposable local stack, never production (production-guard.ts).

export const LAUNCH_COOKIE = "ol_launched";

function admin() {
  const { url, serviceRoleKey } = resolveLocalSupabaseCredentials();
  assertNotProductionSupabaseUrl(url);
  return createClient(url, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
}

async function userId(): Promise<string> {
  const { data, error } = await admin().auth.admin.listUsers();
  if (error) throw error;
  const user = data.users.find((u) => u.email === E2E_USER.email);
  if (!user) throw new Error("e2e user missing");
  return user.id;
}

/** Sets the experience directly and hides every suggestion, so a clip shows only what it is about. */
export async function prepareAccount(experience: "classic" | "express") {
  const db = admin();
  const id = await userId();
  const saved = await db
    .from("profiles")
    .update({ app_experience: experience, app_experience_updated_at: new Date().toISOString() })
    .eq("id", id);
  if (saved.error) throw saved.error;
  const quiet = await db.from("user_feature_discovery").upsert(
    ["app_experience", "app_experience_pay_prompt"].map((feature_key) => ({
      user_id: id,
      feature_key,
      state: "dismissed",
      version: 1,
      shown_count: 1,
    })),
    { onConflict: "user_id,feature_key" },
  );
  if (quiet.error) throw quiet.error;
}

/** A MoMo wallet to pay from, as most people have; only on the disposable stack. */
const GUIDE_ACCOUNT_NAME = "My MoMo";

async function activeWorkspaceId(id: string): Promise<string> {
  const { data, error } = await admin()
    .from("workspace_memberships")
    .select("workspace_id")
    .eq("user_id", id)
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (error || !data) throw error ?? new Error("e2e user has no workspace");
  return (data as { workspace_id: string }).workspace_id;
}

export async function addMomoWallet() {
  const db = admin();
  const ws = await activeWorkspaceId(await userId());
  await db.from("accounts").delete().eq("workspace_id", ws).eq("name", GUIDE_ACCOUNT_NAME);
  const added = await db.from("accounts").insert({ workspace_id: ws, name: GUIDE_ACCOUNT_NAME, provider: "mtn_momo", currency: "RWF" });
  if (added.error) throw added.error;
}

export async function resetAccount() {
  const db = admin();
  const id = await userId();
  await db.from("accounts").delete().eq("workspace_id", await activeWorkspaceId(id)).eq("name", GUIDE_ACCOUNT_NAME);
  await db.from("profiles").update({ app_experience: null, app_experience_updated_at: null }).eq("id", id);
  await db.from("user_feature_discovery").delete().eq("user_id", id);
}
