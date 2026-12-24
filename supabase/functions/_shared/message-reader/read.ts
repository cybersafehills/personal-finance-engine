// One entry point for every caller that turns a message into a transaction:
// the capture pipeline, and the older ingest-momo endpoint.

import type { ParsedTransaction } from "../../ingest-momo/types.ts";
import { parseMomoMessage } from "../../ingest-momo/parser.ts";
import { readByFields, type UnreadReason } from "./fields.ts";
import { identifyOwner, type MessageOwner } from "./identity.ts";

export type TransactionSource = "mtn_momo" | "airtel_money" | "bank_sms";

export type ReadResult =
  | {
    ok: true;
    parsed: ParsedTransaction;
    source: TransactionSource;
    owner: MessageOwner;
  }
  | {
    ok: false;
    reason: UnreadReason | "unknown_provider";
    owner: MessageOwner | null;
  };

const ID_PREFIX: Record<string, string> = {
  airtel_money: "AIRTEL",
  bank_sms: "BANK",
};

/**
 * Transaction ids are unique per Space, not per provider, so an Airtel or bank
 * id equal to an MTN one would be dropped as already recorded. MTN ids keep the
 * form they always had.
 */
function ownId(owner: MessageOwner, id: string | null): string | null {
  if (!id || owner.provider === "mtn_momo") return id;
  const prefix = owner.institution?.toUpperCase() ?? ID_PREFIX[owner.provider];
  return `${prefix}:${id}`;
}

/**
 * `mtnExact` lets ingest-momo pass the MTN adapter's result in place of the
 * exact parser's.
 */
export function readFinancialMessage(
  rawMessage: string,
  receivedAt: string | null,
  mtnExact: (message: string) => ParsedTransaction | null = parseMomoMessage,
): ReadResult {
  const owner = identifyOwner(rawMessage);

  // Exact MTN wordings first, unchanged - unless another provider is clearly
  // the one speaking.
  if (!owner || owner.provider === "mtn_momo") {
    const exact = mtnExact(rawMessage);
    if (exact) {
      return {
        ok: true,
        parsed: exact,
        source: "mtn_momo",
        owner: { provider: "mtn_momo", institution: null },
      };
    }
  }
  if (!owner) return { ok: false, reason: "unknown_provider", owner: null };

  const reading = readByFields(rawMessage, owner, receivedAt);
  if (!reading.ok) return { ok: false, reason: reading.reason, owner };
  return {
    ok: true,
    parsed: {
      ...reading.transaction,
      external_transaction_id: ownId(
        owner,
        reading.transaction.external_transaction_id,
      ),
    },
    source: owner.provider,
    owner,
  };
}
