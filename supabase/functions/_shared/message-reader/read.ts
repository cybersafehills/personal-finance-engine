// One entry point for every caller that turns a message into a transaction:
// the capture pipeline, and the older ingest-momo endpoint.

import type { ParsedTransaction } from "../../ingest-momo/types.ts";
import { parseMomoMessage } from "../../ingest-momo/parser.ts";
import { FAILED, readByFields, REVERSAL, type UnreadReason } from "./fields.ts";
import {
  identifyOwner,
  type MessageOwner,
  withoutSenderNote,
} from "./identity.ts";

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
function ownId(
  owner: MessageOwner,
  id: string | null,
  direction: string,
): string | null {
  if (!id || owner.provider === "mtn_momo") return id;
  const prefix = owner.institution?.toUpperCase() ?? ID_PREFIX[owner.provider];
  // Moving money between two of your own accounts gives two bank messages with
  // ONE reference. They are two entries, one in each wallet, not a repeat.
  const leg = owner.provider === "bank_sms" && direction === "in" ? ":IN" : "";
  return `${prefix}:${id}${leg}`;
}

function saysOtherwise(rawMessage: string): boolean {
  const text = withoutSenderNote(rawMessage.replace(/\s+/g, " ").trim());
  return FAILED.test(text) || REVERSAL.test(text);
}

/**
 * `mtnExact` lets ingest-momo pass the MTN adapter's result in place of the
 * exact parser's. `sender` is the provider the phone names as the sender
 * (sender.ts), or null.
 */
export function readFinancialMessage(
  rawMessage: string,
  receivedAt: string | null,
  mtnExact: (message: string) => ParsedTransaction | null = parseMomoMessage,
  sender: MessageOwner | null = null,
): ReadResult {
  const owner = identifyOwner(rawMessage, sender);

  // Exact MTN wordings first, unchanged - unless another provider is clearly
  // the one speaking. Banks use some of the same sentences ("You have received
  // 5,000 RWF from"), so not when the sender is another provider either.
  if (
    owner
      ? owner.provider === "mtn_momo"
      : !sender || sender.provider === "mtn_momo"
  ) {
    const exact = mtnExact(rawMessage);
    // The exact patterns look at one sentence. If the rest of the message says
    // it failed or was returned, it is not a finished payment.
    if (exact?.status === "success" && saysOtherwise(rawMessage)) {
      return {
        ok: false,
        reason: "unclear_status",
        owner: owner ?? { provider: "mtn_momo", institution: null },
      };
    }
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
        reading.transaction.direction,
      ),
    },
    source: owner.provider,
    owner,
  };
}
