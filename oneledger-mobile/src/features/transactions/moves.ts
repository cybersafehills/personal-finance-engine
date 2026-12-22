import { supabase } from "@/api/supabase";
import { getMessages } from "@/i18n/messages";
import { notifyDataChanged } from "@/offline/runtime";

import {
  DEFAULT_TRANSFER_MATCH_OPTIONS,
  findTransferCandidates,
  isPlausibleTransferPair,
  type TransferCandidateTransaction,
} from "../../../../web/shared/transfer-detection";

// Money moved between the person's own wallets, with the web's own matching
// rules (web/shared/transfer-detection.ts) and the web's own table
// (transfer_links, as in web/app/transactions/transfers/actions.ts). A likely
// pair is only ever offered; the person marks it. Reads and writes run as the
// signed-in user: members see links, only an owner of the Space changes them.

/** A failed read or change. The message is safe to show. */
export class MoveError extends Error {}

export type MoveSide = { id: string; wallet: string; occurredAt: string };
export type Move = {
  /** The saved answer's id once the person has answered; null while it is only a suggestion. */
  linkId: string | null;
  workspaceId: string;
  out: MoveSide;
  in: MoveSide;
  /** What left the first wallet, without its fee, in minor units. */
  amountMinor: number;
  currency: string;
};

/** How far back suggestions look, like the web. */
const LOOKBACK_DAYS = 60;
const PAGE = 1000;
const IDS_PER_REQUEST = 100;
const FIRST_ID = "00000000-0000-0000-0000-000000000000";
const COLUMNS =
  "id, workspace_id, account_id, direction, currency, principal_effect_rwf, occurred_at, settlement_state, dedupe_state, accounts!transactions_account_id_fkey(name)";

type Row = {
  id: string;
  workspace_id: string;
  account_id: string | null;
  direction: string;
  currency: string;
  principal_effect_rwf: number | null;
  occurred_at: string;
  settlement_state: string | null;
  dedupe_state: string;
  accounts: { name: string } | { name: string }[] | null;
};
type Link = { id: string; out_transaction_id: string; in_transaction_id: string; status: "linked" | "dismissed"; created_at: string };
type Answer = { data: unknown; error: { message: string; code?: string } | null };

function client() {
  if (!supabase) throw new MoveError(getMessages().common.notConnected);
  return supabase;
}

async function read<T>(query: PromiseLike<Answer>): Promise<T[]> {
  const { data, error } = await query;
  if (error) throw new MoveError(error.message);
  return (data ?? []) as T[];
}

/** Every row, a page at a time: a missing link would offer a pair already answered. */
async function readAll<T extends { id: string }>(page: (after: string) => PromiseLike<Answer>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const next = await read<T>(page(rows.at(-1)?.id ?? FIRST_ID));
    if (next.length === 0) return rows;
    rows.push(...next);
  }
}

const canMove = (row: Row) =>
  row.settlement_state === "settled" && row.dedupe_state !== "merged" && row.account_id !== null &&
  row.principal_effect_rwf !== null && (row.direction === "in" || row.direction === "out");

const candidate = (row: Row): TransferCandidateTransaction => ({
  id: row.id,
  accountId: row.account_id!,
  direction: row.direction as "in" | "out",
  amountMinor: BigInt(Math.abs(row.principal_effect_rwf!)),
  occurredAt: row.occurred_at,
  currency: row.currency,
});

function side(row: Row): MoveSide {
  const account = Array.isArray(row.accounts) ? row.accounts[0] : row.accounts;
  return { id: row.id, wallet: account?.name ?? getMessages().activity.moves.unknownWallet, occurredAt: row.occurred_at };
}

const toMove = (out: Row, incoming: Row, linkId: string | null): Move => ({
  linkId,
  workspaceId: out.workspace_id,
  out: side(out),
  in: side(incoming),
  amountMinor: Math.abs(out.principal_effect_rwf ?? 0),
  currency: out.currency.trim(),
});

function links(workspaceId: string): Promise<Link[]> {
  return readAll<Link>((after) =>
    client()
      .from("transfer_links")
      .select("id, out_transaction_id, in_transaction_id, status, created_at")
      .eq("workspace_id", workspaceId)
      .gt("id", after)
      .order("id")
      .limit(PAGE),
  );
}

async function rowsById(workspaceId: string, ids: string[]): Promise<Map<string, Row>> {
  const found = new Map<string, Row>();
  for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
    const rows = await read<Row>(
      client().from("transactions").select(COLUMNS).eq("workspace_id", workspaceId).in("id", ids.slice(i, i + IDS_PER_REQUEST)),
    );
    for (const row of rows) found.set(row.id, row);
  }
  return found;
}

export type SpaceMoves = { suggested: Move[]; marked: Move[]; refused: Move[] };

/** The Space's likely pairs not answered yet, and the answers already given (newest first). */
export async function loadMoves(workspaceId: string, nowMs: number = Date.now()): Promise<SpaceMoves> {
  const since = new Date(nowMs - LOOKBACK_DAYS * 24 * 60 * 60_000).toISOString();
  const [recent, answered] = await Promise.all([
    readAll<Row>((after) =>
      client()
        .from("transactions")
        .select(COLUMNS)
        .eq("workspace_id", workspaceId)
        .in("direction", ["in", "out"])
        .eq("settlement_state", "settled")
        .neq("dedupe_state", "merged")
        .gte("occurred_at", since)
        .gt("id", after)
        .order("id")
        .limit(PAGE),
    ),
    links(workspaceId),
  ]);
  // Like the web: an entry already answered about is never suggested again.
  const seen = new Set(answered.flatMap((l) => [l.out_transaction_id, l.in_transaction_id]));
  const open = recent.filter((row) => canMove(row) && !seen.has(row.id));
  const byId = new Map(open.map((row) => [row.id, row]));
  const suggested = findTransferCandidates(open.map(candidate)).map((pair) =>
    toMove(byId.get(pair.outTransactionId)!, byId.get(pair.inTransactionId)!, null),
  );

  const newest = [...answered].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  const legs = await rowsById(workspaceId, [...seen]);
  const withStatus = (status: Link["status"]) =>
    newest.flatMap((l) => {
      const out = legs.get(l.out_transaction_id);
      const incoming = legs.get(l.in_transaction_id);
      return l.status === status && out && incoming ? [toMove(out, incoming, l.id)] : [];
    });
  return { suggested, marked: withStatus("linked"), refused: withStatus("dismissed") };
}

/** What one entry's page shows: the move it is part of, or the entries it may pair with. */
export async function loadMovesFor(transactionId: string): Promise<{ marked: Move | null; suggested: Move[] }> {
  const nothing = { marked: null, suggested: [] };
  const [self] = await read<Row>(client().from("transactions").select(COLUMNS).eq("id", transactionId).limit(1));
  if (!self || (self.direction !== "in" && self.direction !== "out")) return nothing;

  const own = await read<Link>(
    client()
      .from("transfer_links")
      .select("id, out_transaction_id, in_transaction_id, status, created_at")
      .eq("workspace_id", self.workspace_id)
      .eq(self.direction === "out" ? "out_transaction_id" : "in_transaction_id", self.id),
  );
  const pair = (other: Row, linkId: string | null) => (self.direction === "out" ? toMove(self, other, linkId) : toMove(other, self, linkId));
  const otherId = (l: Link) => (self.direction === "out" ? l.in_transaction_id : l.out_transaction_id);

  const link = own.find((l) => l.status === "linked");
  if (link) {
    const other = (await rowsById(self.workspace_id, [otherId(link)])).get(otherId(link));
    return other ? { marked: pair(other, link.id), suggested: [] } : nothing;
  }
  // The person already said what this entry is not: don't ask again.
  if (own.length > 0 || !canMove(self)) return nothing;

  const at = Date.parse(self.occurred_at);
  const reach = DEFAULT_TRANSFER_MATCH_OPTIONS.maxHoursApart * 60 * 60_000;
  const near = await readAll<Row>((after) =>
    client()
      .from("transactions")
      .select(COLUMNS)
      .eq("workspace_id", self.workspace_id)
      .eq("direction", self.direction === "out" ? "in" : "out")
      .eq("currency", self.currency)
      .eq("settlement_state", "settled")
      .neq("dedupe_state", "merged")
      .gte("occurred_at", new Date(at - reach).toISOString())
      .lte("occurred_at", new Date(at + reach).toISOString())
      .gt("id", after)
      .order("id")
      .limit(PAGE),
  );
  const fits = near.filter((row) => {
    if (!canMove(row)) return false;
    const [out, incoming] = self.direction === "out" ? [self, row] : [row, self];
    return isPlausibleTransferPair(candidate(out), candidate(incoming));
  });
  if (fits.length === 0) return nothing;
  const answered = new Set((await links(self.workspace_id)).flatMap((l) => [l.out_transaction_id, l.in_transaction_id]));
  const suggested = fits
    .filter((row) => !answered.has(row.id))
    .sort((a, b) => Math.abs(Date.parse(a.occurred_at) - at) - Math.abs(Date.parse(b.occurred_at) - at))
    .slice(0, 3)
    .map((row) => pair(row, null));
  return { marked: null, suggested };
}

function refuse(error: { code?: string }): MoveError {
  const t = getMessages().activity.moves;
  return new MoveError(error.code === "23505" ? t.alreadyMarked : error.code === "42501" ? t.notAllowed : t.saveFailed);
}

/** Records the person's answer about a pair: a move ("linked"), or not one ("dismissed"). */
export async function answerMove(move: Move, status: "linked" | "dismissed"): Promise<void> {
  const { error } = await client().from("transfer_links").insert({
    workspace_id: move.workspaceId,
    out_transaction_id: move.out.id,
    in_transaction_id: move.in.id,
    status,
  });
  if (error) throw refuse(error);
  notifyDataChanged();
}

/** Takes back an answer. After a move, both entries count as income and spending again. */
export async function undoMove(linkId: string): Promise<void> {
  // Row Level Security refuses a delete by removing nothing, without an error.
  const { data, error } = await client().from("transfer_links").delete().eq("id", linkId).select("id");
  if (error) throw refuse(error);
  if (!data?.length) throw new MoveError(getMessages().activity.moves.notAllowed);
  notifyDataChanged();
}
