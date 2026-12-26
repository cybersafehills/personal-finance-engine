// One payment, two messages. A bank can send a receipt from its app and an alert
// from its core system for the same payment, each with its own reference, so the
// reference alone does not show that they are one.
//
// What does show it: the same amount, the same way, on the same wallet, within
// minutes, leaving the SAME balance. A second payment would have left less.
//
// Pure, no I/O.

import type { ParsedTransaction } from "../ingest-momo/types.ts";

export const SAME_MOVEMENT_MINUTES = 15;

/** A bank transaction already recorded near it: same wallet, amount and way. */
export type Recorded = {
  id: string;
  externalId: string | null;
  balanceAfter: number | null;
  fingerprint: string | null;
};

export type SameMovement =
  | { certain: true; id: string }
  /** One of the two gives no balance: the person is asked, both are kept. */
  | { certain: false; fingerprint: string | null };

/** "BANK_OF_KIGALI:FTCM..." -> "FTCM": which system gave the reference. */
const system = (id: string | null) =>
  id?.split(":")[1]?.match(/^[A-Z]*/i)?.[0].toUpperCase() ?? null;

export function sameMovement(
  parsed: Pick<
    ParsedTransaction,
    "external_transaction_id" | "balance_after_rwf"
  >,
  recorded: Recorded[],
): SameMovement | null {
  const mine = parsed.external_transaction_id;
  // Two references from one system are two payments, whatever else agrees.
  const others = recorded.filter((r) =>
    mine === null || r.externalId === null ||
    system(mine) !== system(r.externalId)
  );
  const balance = parsed.balance_after_rwf;
  const same = balance === null
    ? undefined
    : others.find((r) => r.balanceAfter === balance);
  if (same) return { certain: true, id: same.id };
  const perhaps = others.find((r) =>
    (r.balanceAfter === null) !== (balance === null)
  );
  return perhaps ? { certain: false, fingerprint: perhaps.fingerprint } : null;
}
