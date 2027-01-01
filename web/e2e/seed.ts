import { execFileSync } from "node:child_process";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertNotProductionSupabaseUrl } from "./production-guard";
import { E2E_USER } from "./test-users";

/**
 * Service-role helpers for specs that need a couple of `transactions`
 * rows to exist for the seeded test user (the suite otherwise creates no
 * ledger data). Same hard rule as auth.setup.ts / production-guard.ts:
 * only ever the disposable local Supabase stack, never the linked
 * production project.
 */
function resolveLocalSupabaseCredentials(): {
  url: string;
  serviceRoleKey: string;
} {
  if (
    process.env.E2E_SUPABASE_URL && process.env.E2E_SUPABASE_SERVICE_ROLE_KEY
  ) {
    return {
      url: process.env.E2E_SUPABASE_URL,
      serviceRoleKey: process.env.E2E_SUPABASE_SERVICE_ROLE_KEY,
    };
  }
  const raw = execFileSync("supabase", ["status", "--output", "json"], {
    encoding: "utf8",
    cwd: path.resolve(__dirname, "..", ".."),
  });
  const status = JSON.parse(raw) as {
    API_URL?: string;
    SERVICE_ROLE_KEY?: string;
  };
  if (!status.API_URL || !status.SERVICE_ROLE_KEY) {
    throw new Error(
      "Could not resolve a local Supabase API URL/service-role key from " +
        "`supabase status`. Run `supabase start` first.",
    );
  }
  return { url: status.API_URL, serviceRoleKey: status.SERVICE_ROLE_KEY };
}

/**
 * Now, shifted so its UTC fields read as Kigali's (UTC+2, no summer time).
 * The app's days and months are Kigali's. A spec that builds its dates from
 * plain UTC is a day, or a whole month, behind for two hours after midnight.
 */
export function kigaliNow(now = new Date()): Date {
  return new Date(now.getTime() + 2 * 3600_000);
}

export function adminClient(): SupabaseClient {
  const { url, serviceRoleKey } = resolveLocalSupabaseCredentials();
  assertNotProductionSupabaseUrl(url);
  return createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function testUserId(admin: SupabaseClient): Promise<string> {
  const { data } = await admin.auth.admin.listUsers();
  const user = data.users.find((u) => u.email === E2E_USER.email);
  if (!user) throw new Error("E2E user not provisioned - run the setup project first.");
  return user.id;
}

/**
 * The test user's personal workspace + a single active RWF account,
 * creating the account on first call. Idempotent across specs / re-runs.
 */
export async function ensureWorkspaceAndAccount(
  admin: SupabaseClient = adminClient(),
): Promise<{ workspaceId: string; accountId: string }> {
  const userId = await testUserId(admin);

  // The test user has exactly one workspace - the personal one
  // handle_new_user() provisions (auth.setup.ts creates no orgs).
  const { data: membership, error: mErr } = await admin
    .from("workspace_memberships")
    .select("workspace_id")
    .eq("user_id", userId)
    .eq("role", "owner")
    .eq("status", "active")
    .limit(1)
    .maybeSingle();
  if (mErr || !membership) {
    throw new Error(`Could not resolve the test user's workspace: ${mErr?.message}`);
  }
  const workspaceId = membership.workspace_id as string;

  const { data: existing } = await admin
    .from("accounts")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();
  if (existing?.id) return { workspaceId, accountId: existing.id as string };

  const { data: created, error: aErr } = await admin
    .from("accounts")
    .insert({
      name: "E2E MoMo",
      provider: "mtn_momo",
      currency: "RWF",
      workspace_id: workspaceId,
      is_active: true,
    })
    .select("id")
    .single();
  if (aErr || !created) throw new Error(`Could not create a test account: ${aErr?.message}`);
  return { workspaceId, accountId: created.id as string };
}

export type SeedTxn = {
  transactionType?: string;
  direction?: "in" | "out";
  amountRwf?: number;
  feeRwf?: number;
  counterpartyName?: string | null;
  counterpartyReference?: string | null;
  category?: string | null;
  occurredAt?: string;
  /** Per-spec tag, written to parser_version so cleanup is scoped and
   * parallel spec files don't wipe each other's rows. */
  tag?: string;
};

/** Inserts one settled transaction for the test user. Returns its id. */
export async function seedTransaction(
  txn: SeedTxn,
  admin: SupabaseClient = adminClient(),
): Promise<string> {
  const { workspaceId, accountId } = await ensureWorkspaceAndAccount(admin);
  const direction = txn.direction ?? "out";
  const amount = txn.amountRwf ?? 1000;
  const fee = txn.feeRwf ?? 0;
  const principalEffect = direction === "out" ? -amount : amount;
  const feeEffect = direction === "out" ? -fee : 0;

  const { data, error } = await admin
    .from("transactions")
    .insert({
      account_id: accountId,
      workspace_id: workspaceId,
      source: "manual",
      transaction_type: txn.transactionType ?? "send_money",
      direction,
      status: "success",
      currency: "RWF",
      amount_rwf: amount,
      fee_rwf: fee,
      principal_effect_rwf: principalEffect,
      fee_effect_rwf: feeEffect,
      settlement_state: "settled",
      affects_balance: true,
      effect_reason: "manual_entry",
      counterparty_name: txn.counterpartyName ?? "Seed Counterparty",
      counterparty_reference: txn.counterpartyReference ?? null,
      occurred_at: txn.occurredAt ?? new Date().toISOString(),
      category: txn.category ?? null,
      category_source: txn.category ? "manual" : null,
      parser_version: txn.tag ? `e2e-seed:${txn.tag}` : "e2e-seed:default",
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`seedTransaction failed: ${error?.message}`);
  return data.id as string;
}

/**
 * Removes e2e-seeded transactions. Pass the same `tag` the spec seeded
 * with so parallel spec files never wipe each other's rows.
 */
export async function cleanupSeededTransactions(
  tag: string,
  admin: SupabaseClient = adminClient(),
): Promise<void> {
  await admin
    .from("transactions")
    .delete()
    .eq("parser_version", `e2e-seed:${tag}`);
}

const IMPORT_SOURCE_NAME = "E2E Import Source";

/**
 * A `financial_sources` row owned by the test user plus a linked
 * `accounts` row in the personal workspace — the pair the Import Studio's
 * "Import into" picker (`listImportTargetSources`) and
 * `setImportBatchTarget` require. Idempotent across specs / re-runs.
 */
export async function ensureImportTargetSource(
  admin: SupabaseClient = adminClient(),
): Promise<{ workspaceId: string; sourceId: string; accountId: string }> {
  const userId = await testUserId(admin);
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);

  const { data: existingSource } = await admin
    .from("financial_sources")
    .select("id")
    .eq("owner_user_id", userId)
    .eq("display_name", IMPORT_SOURCE_NAME)
    .limit(1)
    .maybeSingle();

  const sourceId = existingSource?.id ??
    (await admin
      .from("financial_sources")
      .insert({
        owner_user_id: userId,
        provider: "bank",
        source_type: "bank_account",
        display_name: IMPORT_SOURCE_NAME,
        currency: "RWF",
      })
      .select("id")
      .single()).data!.id as string;

  const { data: existingAccount } = await admin
    .from("accounts")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("financial_source_id", sourceId)
    .limit(1)
    .maybeSingle();

  const accountId = existingAccount?.id ??
    (await admin
      .from("accounts")
      .insert({
        workspace_id: workspaceId,
        name: IMPORT_SOURCE_NAME,
        provider: "bank",
        currency: "RWF",
        is_active: true,
        financial_source_id: sourceId,
      })
      .select("id")
      .single()).data!.id as string;

  return { workspaceId, sourceId, accountId };
}

/**
 * Tears down everything an Import Studio e2e run creates: the ledger rows
 * it committed (`source='import'`), the staging rows + batches, and the
 * dedicated import source/account from `ensureImportTargetSource`.
 */
export async function cleanupImportArtifacts(
  admin: SupabaseClient = adminClient(),
): Promise<void> {
  const userId = await testUserId(admin);
  const { workspaceId } = await ensureWorkspaceAndAccount(admin);

  // commit_import_batch writes a raw_financial_events row per imported
  // transaction; its `canonical_transaction_id` FK has no ON DELETE, so
  // the raw events must go first or the transactions delete throws (and
  // leaves rows that break downstream empty-state specs).
  const { data: imported } = await admin
    .from("transactions")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("source", "import");
  const importedIds = (imported ?? []).map((t) => t.id as string);
  if (importedIds.length > 0) {
    await admin
      .from("raw_financial_events")
      .delete()
      .in("canonical_transaction_id", importedIds);
    await admin.from("transactions").delete().in("id", importedIds);
  }
  await admin.from("import_records").delete().eq("workspace_id", workspaceId);
  await admin.from("import_batches").delete().eq("workspace_id", workspaceId);

  const { data: source } = await admin
    .from("financial_sources")
    .select("id")
    .eq("owner_user_id", userId)
    .eq("display_name", IMPORT_SOURCE_NAME)
    .limit(1)
    .maybeSingle();
  if (source?.id) {
    await admin
      .from("accounts")
      .delete()
      .eq("financial_source_id", source.id)
      .eq("workspace_id", workspaceId);
    await admin.from("financial_sources").delete().eq("id", source.id);
  }
}
