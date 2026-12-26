// Loads the wallets chooseWallet() decides between. Kept apart from wallet.ts so
// the decision itself stays pure and testable.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { MessageOwner } from "./identity.ts";
import {
  chooseWallet,
  type WalletCandidate,
  type WalletChoice,
} from "./wallet.ts";

const COLUMNS =
  "id, workspace_id, name, provider, currency, is_active, archived_at, financial_sources(owner_user_id, display_name, masked_identifier)";

type Row = {
  id: string;
  workspace_id: string;
  name: string | null;
  provider: string | null;
  currency: string;
  is_active: boolean;
  archived_at: string | null;
  financial_sources: unknown;
};

function toCandidate(row: Row): WalletCandidate {
  // PostgREST gives an embedded to-one as an object or a one-element array.
  const embedded = Array.isArray(row.financial_sources)
    ? row.financial_sources[0]
    : row.financial_sources;
  const source = (embedded ?? {}) as {
    owner_user_id?: string | null;
    display_name?: string | null;
    masked_identifier?: string | null;
  };
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    provider: row.provider,
    currency: row.currency,
    isActive: row.is_active,
    archivedAt: row.archived_at,
    ownerUserId: source.owner_user_id ?? null,
    names: [row.name, source.display_name].filter((n): n is string => !!n),
    maskedIdentifier: source.masked_identifier ?? null,
  };
}

/** Throws on a database error: the caller retries, it never falls back to a wallet. */
export async function findWalletFor(
  // deno-lint-ignore no-explicit-any
  client: SupabaseClient<any, any, any>,
  boundAccountId: string,
  owner: MessageOwner,
  accountDigits: string | null,
): Promise<WalletChoice> {
  const { data: boundRow, error } = await client.from("accounts")
    .select(COLUMNS).eq("id", boundAccountId).maybeSingle();
  if (error) throw new Error("wallet_lookup_failed");
  if (!boundRow) return { ok: false, reason: "NO_MATCHING_WALLET" };
  const bound = toCandidate(boundRow as unknown as Row);
  const direct = chooseWallet(bound, [], owner, accountDigits);
  if (direct.ok) return direct;

  const { data: rows, error: listError } = await client.from("accounts")
    .select(COLUMNS).eq("workspace_id", bound.workspaceId)
    .eq("is_active", true).is("archived_at", null);
  if (listError) throw new Error("wallet_lookup_failed");
  const wallets = ((rows ?? []) as unknown as Row[]).map(toCandidate);

  // Some ways of adding a wallet never recorded whose it is. In a Space with one
  // person there is no doubt; with more, it stays unknown and is not used.
  if ([bound, ...wallets].some((w) => w.ownerUserId === null)) {
    const { data: members, error: memberError } = await client
      .from("workspace_memberships").select("user_id")
      .eq("workspace_id", bound.workspaceId).eq("status", "active").limit(2);
    if (memberError) throw new Error("wallet_lookup_failed");
    if (members?.length === 1) {
      for (const w of [bound, ...wallets]) {
        w.ownerUserId ??= members[0].user_id as string;
      }
    }
  }
  return chooseWallet(
    bound,
    wallets,
    owner,
    accountDigits,
  );
}
