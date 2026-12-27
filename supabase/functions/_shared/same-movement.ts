// One payment, two messages. A bank can send a receipt from its app and an alert
// from its core system for the same payment, each with its own reference, so the
// reference alone does not show that they are one.
//
// What does show it: the same amount, the same way, on the same wallet, at the
// same time, leaving the SAME balance. A second payment would have left less.
//
// Pure, no I/O.

import type { ParsedTransaction } from "../ingest-momo/types.ts";

const MINUTES = 15;
/** Without a balance to compare, only messages this close are surely one payment. */
const SURE_MINUTES = 3;
const DAY_MS = 86_400_000;

/** A bank transaction already recorded that day: same wallet, amount and way. */
export type Recorded = {
  id: string;
  externalId: string | null;
  balanceAfter: number | null;
  fingerprint: string | null;
  occurredAt: string;
  /** Its metadata.occurred_at_from: did its message give the minute? */
  timeFrom: string | null;
};

export type SameMovement =
  | { certain: true; id: string }
  /** Too little to tell: both are kept, marked as a possible repeat. */
  | { certain: false; fingerprint: string | null };

/** "BANK_OF_KIGALI:FTCM..." -> "FTCM": which system gave the reference. */
const system = (id: string | null) =>
  id?.split(":")[1]?.match(/^[A-Z]*/i)?.[0].toUpperCase() ?? null;

const kigaliDay = (at: string) =>
  Math.floor((Date.parse(at) + 2 * 3_600_000) / DAY_MS);

/** The Kigali day of a payment, and the minutes around midnight beside it. */
export function dayAround(at: string): { from: string; to: string } {
  const start = kigaliDay(at) * DAY_MS - 2 * 3_600_000;
  return {
    from: new Date(start - MINUTES * 60_000).toISOString(),
    to: new Date(start + DAY_MS + MINUTES * 60_000).toISOString(),
  };
}

export function sameMovement(
  parsed: Pick<
    ParsedTransaction,
    "external_transaction_id" | "balance_after_rwf" | "occurred_at" | "metadata"
  >,
  recorded: Recorded[],
): SameMovement | null {
  const mine = parsed.external_transaction_id;
  const exact = parsed.metadata.occurred_at_from === "message";
  const within = (r: Recorded, minutes: number) =>
    Math.abs(Date.parse(r.occurredAt) - Date.parse(parsed.occurred_at)) <=
      minutes * 60_000;
  const near = (r: Recorded) => within(r, MINUTES);
  // Two references from one system are two payments, whatever else agrees.
  const others = recorded.filter((r) =>
    mine === null || r.externalId === null ||
    system(mine) !== system(r.externalId)
  );
  const balance = parsed.balance_after_rwf;
  const same = balance === null
    ? undefined
    : others.find((r) =>
      r.balanceAfter === balance &&
      // A notice that gives only the day can come hours later.
      (near(r) || ((!exact || r.timeFrom !== "message") &&
        kigaliDay(r.occurredAt) === kigaliDay(parsed.occurred_at)))
    );
  if (same) return { certain: true, id: same.id };
  const oneBalance = others.filter((r) =>
    near(r) && (r.balanceAfter === null) !== (balance === null)
  );
  // Two of the bank's systems, each with its own reference: one payment told
  // twice. When both print the minute and those are apart, it may as well be two
  // equal payments with one message each: both are kept, for the person to say.
  const told = oneBalance.find((r) =>
    mine !== null && r.externalId !== null &&
    (!exact || r.timeFrom !== "message" || within(r, SURE_MINUTES))
  );
  if (told) return { certain: true, id: told.id };
  return oneBalance.length > 0
    ? { certain: false, fingerprint: oneBalance[0].fingerprint }
    : null;
}
