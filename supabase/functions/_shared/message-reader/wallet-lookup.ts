// Loads the wallets chooseWallet() decides between. Kept apart from wallet.ts so
// the decision itself stays pure and testable.

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { ownEnding, readByFields, type WalletClues } from "./fields.ts";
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

const HISTORY_COLUMNS =
  "occurred_at, created_at, direction, balance_after_rwf, principal_effect_rwf, fee_effect_rwf, momo_messages(raw_message), message_checks(momo_messages(raw_message))";
const HISTORY_LENGTH = 40;

type Past = {
  occurred_at: string;
  created_at: string;
  direction: string;
  balance_after_rwf: number | null;
  principal_effect_rwf: number | null;
  fee_effect_rwf: number | null;
  momo_messages: unknown;
  message_checks: unknown;
};

const one = (v: unknown): Record<string, unknown> | null =>
  ((Array.isArray(v) ? v[0] : v) ?? null) as Record<string, unknown> | null;
const text = (v: unknown): string | null => {
  const raw = one(v)?.raw_message;
  return typeof raw === "string" ? raw : null;
};

/**
 * What a wallet's own past says: the account endings its messages showed, and
 * what it held just before `at`. An answer the person gave ("this was my Equity
 * wallet") counts like a message that was read, so one answer is enough for
 * the payments that follow. A payment moved to another wallet teaches there.
 */
async function addHistory(
  // deno-lint-ignore no-explicit-any
  client: SupabaseClient<any, any, any>,
  wallet: WalletCandidate,
  at: string,
): Promise<void> {
  const [past, stated] = await Promise.all([
    client.from("transactions").select(HISTORY_COLUMNS)
      .eq("account_id", wallet.id).neq("dedupe_state", "merged")
      .lte("occurred_at", at)
      .order("occurred_at", { ascending: false })
      .order("created_at", { ascending: false }).limit(HISTORY_LENGTH),
    client.from("balance_observations").select("amount_minor, as_of")
      .eq("account_id", wallet.id).lte("as_of", at)
      .order("as_of", { ascending: false })
      .order("created_at", { ascending: false }).limit(1),
  ]);
  if (past.error || stated.error) throw new Error("wallet_lookup_failed");
  const rows = (past.data ?? []) as unknown as Past[];
  const said = (stated.data ?? [])[0] as
    | { amount_minor: number; as_of: string }
    | undefined;

  const endings = new Set<string>();
  let held: number | null = null;
  let since = 0;
  let known = true;
  for (const row of rows) {
    const answered = text(one(row.message_checks)?.momo_messages);
    const raw = text(row.momo_messages) ?? answered;
    const ending = raw && (row.direction === "in" || row.direction === "out")
      ? ownEnding(raw, row.direction)
      : null;
    if (ending) endings.add(ending);
    if (held !== null || !known) continue;
    // The person's own statement is newer than this payment and all before it.
    if (said && Date.parse(said.as_of) >= Date.parse(row.occurred_at)) {
      held = Number(said.amount_minor) + since;
      continue;
    }
    let balance = row.balance_after_rwf;
    if (balance === null && answered) {
      // The person said it is this bank wallet's: no need to find out again.
      const reading = readByFields(
        answered,
        { provider: "bank_sms", institution: null },
        row.occurred_at,
      );
      balance = reading.ok ? reading.transaction.balance_after_rwf : null;
    }
    if (balance !== null) {
      held = Number(balance) + since;
      continue;
    }
    if (row.principal_effect_rwf === null || row.fee_effect_rwf === null) {
      known = false;
      continue;
    }
    since += Number(row.principal_effect_rwf) + Number(row.fee_effect_rwf);
  }
  if (held === null && known && said && rows.length < HISTORY_LENGTH) {
    held = Number(said.amount_minor) + since;
  }
  wallet.knownEndings = [...endings];
  wallet.heldBefore = held;
}

/**
 * Throws on a database error: the caller retries, it never falls back to a
 * wallet. A bank wallet's history is read only when the message was read too
 * (`clues.occurredAt`): the capture endpoint only asks whether any wallet fits.
 */
export async function findWalletFor(
  // deno-lint-ignore no-explicit-any
  client: SupabaseClient<any, any, any>,
  boundAccountId: string,
  owner: MessageOwner,
  clues: WalletClues,
): Promise<WalletChoice> {
  const { data: boundRow, error } = await client.from("accounts")
    .select(COLUMNS).eq("id", boundAccountId).maybeSingle();
  if (error) throw new Error("wallet_lookup_failed");
  if (!boundRow) return { ok: false, reason: "NO_MATCHING_WALLET" };
  const bound = toCandidate(boundRow as unknown as Row);
  if (owner.provider !== "bank_sms" || !bound.isActive || bound.archivedAt) {
    const direct = chooseWallet(bound, [], owner, clues);
    if (direct.ok) return direct;
  }

  const { data: rows, error: listError } = await client.from("accounts")
    .select(COLUMNS).eq("workspace_id", bound.workspaceId)
    .eq("is_active", true).is("archived_at", null);
  if (listError) throw new Error("wallet_lookup_failed");
  const others = ((rows ?? []) as unknown as Row[]).map(toCandidate)
    .filter((w) => w.id !== bound.id);
  const wallets = [bound, ...others];

  // Some ways of adding a wallet never recorded whose it is. In a Space with one
  // person there is no doubt; with more, it stays unknown and is not used.
  if (wallets.some((w) => w.ownerUserId === null)) {
    const { data: members, error: memberError } = await client
      .from("workspace_memberships").select("user_id")
      .eq("workspace_id", bound.workspaceId).eq("status", "active").limit(2);
    if (memberError) throw new Error("wallet_lookup_failed");
    if (members?.length === 1) {
      for (const w of wallets) {
        w.ownerUserId ??= members[0].user_id as string;
      }
    }
  }
  if (owner.provider === "bank_sms" && clues.occurredAt) {
    const at = clues.occurredAt;
    await Promise.all(
      wallets.filter((w) =>
        w.provider === "bank" && w.currency === "RWF" &&
        (w.id === bound.id || w.ownerUserId === bound.ownerUserId)
      ).map((w) => addHistory(client, w, at)),
    );
  }
  return chooseWallet(bound, others, owner, clues);
}
