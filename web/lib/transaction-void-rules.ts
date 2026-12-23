// Voiding a wrong transaction (20270409000000): the words and the "add it again"
// draft. Pure, so it is tested without a database. The database decides who may
// void and what happens to every total.

export const VOID_REASONS = [
  { value: "wrong_details", label: "The amount or details are wrong" },
  { value: "entered_twice", label: "It is here twice" },
  { value: "did_not_happen", label: "It did not happen" },
  { value: "other", label: "Another reason" },
] as const;

export function voidReasonLabel(reason: string | null): string {
  return VOID_REASONS.find((r) => r.value === reason)?.label ?? "Another reason";
}

/** The database's refusal codes (void_transaction / restore_transaction) in plain words. */
export function voidErrorMessage(message: string | undefined): string {
  if (message?.includes("linked_to_payment")) {
    return "This is linked to a payment or a payment request, so it can't be removed.";
  }
  if (message?.includes("linked_to_bill")) {
    return "This pays a bill. Unlink it from the bill first, then remove it.";
  }
  if (message?.includes("already_merged")) {
    return "This was merged into another transaction, so it is already left out of your totals.";
  }
  if (message?.includes("transaction_not_found")) {
    return "You can't change this transaction.";
  }
  return "Nothing was changed. Check your connection and try again.";
}

/** An exact amount as typed text: 50000 RWF is "50000", 1250 EUR cents is "12.50". */
export function minorToAmountText(minor: number, currency: string): string {
  if (currency.trim() === "RWF") return String(minor);
  const digits = String(minor).padStart(3, "0");
  return `${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

const MANUAL_TYPES = [
  "merchant_payment", "send_money", "money_received", "airtime", "cash_withdrawal",
  "cash_deposit", "bill_payment", "bank_transfer", "other",
];
// The names automatic recording uses for the same things.
const SAME_AS: Record<string, string> = {
  transfer_out: "send_money",
  transfer_in: "money_received",
  cash_out: "cash_withdrawal",
  cash_in: "cash_deposit",
};

export type CorrectionSource = {
  account_id: string | null;
  transaction_type: string;
  direction: string;
  currency: string;
  amount_rwf: number;
  fee_rwf: number;
  occurred_at: string;
  counterparty_name: string | null;
  category: string | null;
  notes: string | null;
};

export type ManualTransactionDraft = {
  accountId: string | null;
  transactionType: string;
  direction: "in" | "out";
  amountText: string;
  feeText: string;
  occurredAt: string;
  counterpartyName: string;
  category: string;
  notes: string;
};

/** The add form filled in from a voided transaction, ready to correct. */
export function correctionDraft(row: CorrectionSource): ManualTransactionDraft {
  const type = SAME_AS[row.transaction_type] ?? row.transaction_type;
  const direction = row.direction === "in" ? "in" : "out";
  return {
    accountId: row.account_id,
    transactionType: MANUAL_TYPES.includes(type) ? type : "other",
    direction,
    amountText: minorToAmountText(row.amount_rwf, row.currency),
    feeText: direction === "out" && row.fee_rwf > 0 ? minorToAmountText(row.fee_rwf, row.currency) : "",
    occurredAt: row.occurred_at,
    counterpartyName: row.counterparty_name ?? "",
    category: row.category ?? "",
    notes: row.notes ?? "",
  };
}
