import { kigaliDayBoundsUtc } from "@/lib/kigali-time";
import { toMinorUnits, type SupportedCurrency } from "@/lib/money";
import { getMessages } from "@/i18n/messages";

// Building a manually entered transaction. These are the rules of the web's
// createManualTransaction (web/app/transactions/actions.ts), validated here
// first so the person gets a friendly message; the database function
// create_manual_transaction (20261222000000) re-checks everything, derives the
// workspace and currency from the account and computes the principal/fee
// effects, so none of that is the app's to get wrong. Kept pure so it is
// tested without a database.

export type ManualTransactionType =
  | "send_money"
  | "merchant_payment"
  | "money_received"
  | "airtime"
  | "cash_withdrawal"
  | "cash_deposit"
  | "bill_payment"
  | "bank_transfer"
  | "other";

export const MANUAL_TYPES: { key: ManualTransactionType; label: string; direction: "in" | "out" }[] = [
  { key: "merchant_payment", label: "Paid a merchant", direction: "out" },
  { key: "send_money", label: "Sent money", direction: "out" },
  { key: "money_received", label: "Received money", direction: "in" },
  { key: "airtime", label: "Airtime", direction: "out" },
  { key: "bill_payment", label: "Bill payment", direction: "out" },
  { key: "cash_withdrawal", label: "Cash withdrawal", direction: "out" },
  { key: "cash_deposit", label: "Cash deposit", direction: "in" },
  { key: "bank_transfer", label: "Bank transfer", direction: "out" },
  { key: "other", label: "Other", direction: "out" },
];

export function defaultDirection(type: ManualTransactionType): "in" | "out" {
  return MANUAL_TYPES.find((t) => t.key === type)?.direction ?? "out";
}

export type ManualAccount = {
  id: string;
  name: string;
  workspaceId: string;
  currency: SupportedCurrency;
};

export type When =
  | { kind: "now" }
  | { kind: "yesterday" }
  /** `dateKey` is a Kigali calendar day (YYYY-MM-DD); `timeText` is 24-hour HH:MM. */
  | { kind: "custom"; dateKey: string; timeText: string };

export type ManualForm = {
  transactionType: ManualTransactionType;
  direction: "in" | "out";
  amountText: string;
  feeText: string;
  when: When;
  counterpartyName: string;
  notes: string;
};

/** Arguments of the create_manual_transaction database function. */
export type ManualTransactionArgs = {
  p_account_id: string;
  p_transaction_type: ManualTransactionType;
  p_direction: "in" | "out";
  p_amount_minor: number;
  p_fee_minor: number;
  p_occurred_at: string;
  p_counterparty_name: string | null;
  p_notes: string | null;
};

export type BuildResult =
  | { ok: true; args: ManualTransactionArgs }
  | { ok: false; error: string };

/** Far above any real amount; keeps every figure an exact JS integer. */
const MAX_MINOR = 1_000_000_000_000;
const FUTURE_SLACK_MS = 5 * 60_000;
const DAY_MS = 24 * 60 * 60_000;
const MAX_COUNTERPARTY = 120;
const MAX_NOTES = 500;

/** The instant for a custom Kigali date and time, or an error message. */
export function resolveWhen(when: When, nowMs: number): { ok: true; iso: string } | { ok: false; error: string } {
  if (when.kind === "now") return { ok: true, iso: new Date(nowMs).toISOString() };
  if (when.kind === "yesterday") return { ok: true, iso: new Date(nowMs - DAY_MS).toISOString() };

  const dateKey = when.dateKey.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return { ok: false, error: getMessages().account.manual.dateFormat };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return { ok: false, error: getMessages().account.manual.noSuchDate };
  }
  const time = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(when.timeText.trim() || "12:00");
  if (!time) return { ok: false, error: getMessages().account.manual.timeFormat };

  const instant = new Date(
    kigaliDayBoundsUtc(dateKey).startUtc.getTime() +
      (Number(time[1]) * 60 + Number(time[2])) * 60_000,
  );
  if (instant.getTime() > nowMs + FUTURE_SLACK_MS) {
    return { ok: false, error: getMessages().account.manual.future };
  }
  return { ok: true, iso: instant.toISOString() };
}

function parseAmount(text: string, currency: SupportedCurrency): bigint | null {
  try {
    return toMinorUnits(text, currency);
  } catch {
    return null;
  }
}

export function buildManualTransaction(
  form: ManualForm,
  account: ManualAccount,
  nowMs: number,
): BuildResult {
  const amount = parseAmount(form.amountText, account.currency);
  if (amount === null) return { ok: false, error: getMessages().account.manual.amount };
  if (amount <= BigInt(0)) return { ok: false, error: getMessages().account.manual.positive };
  if (amount > BigInt(MAX_MINOR)) return { ok: false, error: getMessages().account.manual.tooLarge };

  // Fees are only modelled on money going out (as on the web and in ingestion).
  let fee = BigInt(0);
  if (form.direction === "out" && form.feeText.trim()) {
    const parsed = parseAmount(form.feeText, account.currency);
    if (parsed === null) return { ok: false, error: getMessages().account.manual.fee };
    if (parsed < BigInt(0)) return { ok: false, error: getMessages().account.manual.feeNegative };
    if (parsed > BigInt(MAX_MINOR)) return { ok: false, error: getMessages().account.manual.feeTooLarge };
    fee = parsed;
  }

  const when = resolveWhen(form.when, nowMs);
  if (!when.ok) return when;

  const counterparty = form.counterpartyName.trim();
  const notes = form.notes.trim();
  if (counterparty.length > MAX_COUNTERPARTY) {
    return { ok: false, error: getMessages().account.manual.nameLength(MAX_COUNTERPARTY) };
  }
  if (notes.length > MAX_NOTES) {
    return { ok: false, error: getMessages().account.manual.noteLength(MAX_NOTES) };
  }

  return {
    ok: true,
    args: {
      p_account_id: account.id,
      p_transaction_type: form.transactionType,
      p_direction: form.direction,
      p_amount_minor: Number(amount),
      p_fee_minor: Number(fee),
      p_occurred_at: when.iso,
      p_counterparty_name: counterparty || null,
      p_notes: notes || null,
    },
  };
}
