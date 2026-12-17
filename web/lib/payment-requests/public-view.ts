// Maps the resolve_payment_request RPC row to what the public page may show.
// Pure (imports only pure modules). The destination is only ever present
// while the request is open and unexpired - the database withholds it
// otherwise, and this mapper refuses to show one for any other status even if
// a row somehow carried it (defence in depth).

import { formatMoney, isSupportedCurrency, minorUnitsPerMajor } from "../money.ts";
import { normalizeMsisdn } from "../counterparties/normalize.ts";
import { type EffectiveStatus, payerFacingLabel } from "./payment-request.ts";

export type ResolveRow = {
  status: string;
  amount_minor: number | string | null;
  currency: string;
  recipient_display: string;
  reference: string | null;
  description?: string | null;
  expires_at: string;
  destination_type: string | null;
  destination_value: string | null;
};

export type PublicPaymentRequestView = {
  status: EffectiveStatus;
  statusLabel: string;
  amountText: string;
  /** Whole amount in minor units (RWF has none) and its currency - for building a pay hand-off. */
  amountMinor: string | null;
  /** Plain major-unit amount, retaining decimal precision when copied. */
  amountCopyText: string | null;
  currency: string;
  recipientDisplay: string;
  reference: string | null;
  description?: string | null;
  expiresAt: string;
  /** Present only for an open request. */
  destination:
    | { type: "momo_phone"; display: string; value: string }
    | { type: "merchant_code"; display: string; value: string }
    | null;
};

const STATUSES: readonly EffectiveStatus[] = [
  "open",
  "expired",
  "cancelled",
  "marked_paid_by_owner",
  "matched",
];

/** +250 793 000 439 */
export function formatMsisdn(msisdn: string): string {
  const n = normalizeMsisdn(msisdn);
  return n
    ? `+${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6, 9)} ${n.slice(9)}`
    : msisdn;
}

export function toPublicView(row: ResolveRow): PublicPaymentRequestView | null {
  if (!(STATUSES as readonly string[]).includes(row.status)) return null;
  if (!isSupportedCurrency(row.currency)) return null;
  let amount: bigint | null = null;
  try {
    if (row.amount_minor !== null) {
      if (typeof row.amount_minor === "number" && !Number.isSafeInteger(row.amount_minor)) return null;
      amount = BigInt(row.amount_minor);
    }
  } catch {
    return null;
  }
  if (amount !== null && (amount <= 0n || amount > 1_000_000_000_000n)) return null;

  const status = row.status as EffectiveStatus;
  let destination: PublicPaymentRequestView["destination"] = null;
  if (status === "open") {
    if (!row.destination_value) return null; // an open request must carry one
    if (
      row.destination_type === "momo_phone" &&
      normalizeMsisdn(row.destination_value)
    ) {
      destination = {
        type: "momo_phone",
        display: formatMsisdn(row.destination_value),
        value: normalizeMsisdn(row.destination_value)!,
      };
    } else if (
      row.destination_type === "merchant_code" &&
      /^[0-9]{4,8}$/.test(row.destination_value)
    ) {
      destination = {
        type: "merchant_code",
        display: row.destination_value,
        value: row.destination_value,
      };
    } else {
      return null; // an open request must carry a valid destination
    }
  }

  return {
    status,
    statusLabel: payerFacingLabel(status),
    amountText: amount === null ? `Payer chooses · ${row.currency}` : formatMoney(amount, row.currency),
    amountMinor: amount?.toString() ?? null,
    amountCopyText: amount === null ? null : minorUnitsPerMajor(row.currency) === 1
      ? amount.toString() : `${amount.toString().padStart(3, "0").slice(0, -2)}.${amount.toString().padStart(3, "0").slice(-2)}`,
    currency: row.currency,
    recipientDisplay: row.recipient_display,
    reference: row.reference,
    description: typeof row.description === "string" ? row.description : null,
    expiresAt: row.expires_at,
    destination,
  };
}

export function isPaymentRequestsEnabled(
  env: { PAYMENT_REQUESTS_ENABLED?: string },
): boolean {
  return env.PAYMENT_REQUESTS_ENABLED === "true";
}
