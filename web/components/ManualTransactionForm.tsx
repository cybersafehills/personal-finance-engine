"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createManualTransaction } from "../app/transactions/actions";
import type { AccountRow } from "../lib/queries";
import { amountReading } from "../lib/typed-amount";
import type { ManualTransactionDraft } from "../lib/transaction-void-rules";

const TRANSACTION_TYPE_OPTIONS = [
  { value: "merchant_payment", label: "Merchant payment" },
  { value: "send_money", label: "Send money" },
  { value: "money_received", label: "Money received" },
  { value: "airtime", label: "Airtime" },
  { value: "cash_withdrawal", label: "Cash withdrawal" },
  { value: "cash_deposit", label: "Cash deposit" },
  { value: "bill_payment", label: "Bill payment" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "other", label: "Other" },
] as const;

function localDatetimeValue(iso?: string): string {
  const now = iso ? new Date(iso) : new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  return now.toISOString().slice(0, 16);
}

export function ManualTransactionForm({
  accounts,
  categorySuggestions = [],
  defaultAccountId,
  draft,
}: {
  accounts: AccountRow[];
  defaultAccountId?: string;
  categorySuggestions?: string[];
  /** Starting values, when correcting an entry that was voided. */
  draft?: ManualTransactionDraft;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [accountId, setAccountId] = useState(defaultAccountId ?? accounts[0]?.id ?? "");
  const [direction, setDirection] = useState<"in" | "out">(draft?.direction ?? "out");
  const [transactionType, setTransactionType] = useState(draft?.transactionType ?? "merchant_payment");
  const [amountText, setAmountText] = useState(draft?.amountText ?? "");
  const [feeText, setFeeText] = useState(draft?.feeText ?? "");
  const [occurredAt, setOccurredAt] = useState(() => localDatetimeValue(draft?.occurredAt));
  const [counterpartyName, setCounterpartyName] = useState(draft?.counterpartyName ?? "");
  const [category, setCategory] = useState(draft?.category ?? "");
  const [notes, setNotes] = useState(draft?.notes ?? "");

  const selectedAccount = accounts.find((a) => a.id === accountId);
  const currency = selectedAccount?.currency ?? "";
  const keypad = currency === "RWF" ? "numeric" : "decimal";

  if (accounts.length === 0) {
    return (
      <p className="text-sm text-text-muted">
        Add an account first — a manual transaction must belong to one.
      </p>
    );
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    // Web entries are not queued offline: keep what was typed and say so.
    if (!navigator.onLine) {
      setErrorMessage("You're offline, so nothing was saved. Reconnect and try again.");
      return;
    }
    startTransition(async () => {
      const result = await createManualTransaction({
        accountId,
        transactionType,
        direction,
        amountText,
        feeText,
        occurredAt: new Date(occurredAt).toISOString(),
        counterpartyName,
        category,
        notes,
      }).catch(() => null);
      if (!result) {
        // The request may have arrived even though no answer came back.
        setErrorMessage("The connection dropped. Check your transactions before trying again.");
        return;
      }
      if (!result.ok) {
        setErrorMessage(result.error);
        return;
      }
      router.push(`/transactions/${result.transactionId}`);
    });
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Account</span>
        <select
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          required
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name} ({a.currency})</option>
          ))}
        </select>
      </label>

      <div className="flex gap-2 rounded-control bg-background p-1 text-sm">
        {(["out", "in"] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDirection(d)}
            className={`flex-1 rounded-control py-1.5 font-medium transition-colors ${
              direction === d ? "bg-surface text-text-primary shadow-sm" : "text-text-muted"
            }`}
          >
            {d === "out" ? "Money out" : "Money in"}
          </button>
        ))}
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Type</span>
        <select
          value={transactionType}
          onChange={(e) => setTransactionType(e.target.value)}
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        >
          {TRANSACTION_TYPE_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </label>

      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-text-secondary">
            Amount {selectedAccount ? `(${selectedAccount.currency})` : ""}
          </span>
          <input
            type="text"
            inputMode={keypad}
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            required
            className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
          />
          {amountReading(amountText, currency) && (
            <span className="text-xs text-text-muted">{amountReading(amountText, currency)}</span>
          )}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium text-text-secondary">Fee (optional)</span>
          <input
            type="text"
            inputMode={keypad}
            value={feeText}
            onChange={(e) => setFeeText(e.target.value)}
            className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
          />
          {amountReading(feeText, currency) && (
            <span className="text-xs text-text-muted">{amountReading(feeText, currency)}</span>
          )}
        </label>
      </div>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">When</span>
        <input
          type="datetime-local"
          value={occurredAt}
          onChange={(e) => setOccurredAt(e.target.value)}
          required
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Counterparty (optional)</span>
        <input
          type="text"
          value={counterpartyName}
          onChange={(e) => setCounterpartyName(e.target.value)}
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        />
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Category (optional)</span>
        <input
          type="text"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="e.g. Groceries"
          list={categorySuggestions.length > 0 ? "manual-txn-category-suggestions" : undefined}
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        />
        {categorySuggestions.length > 0 && (
          <datalist id="manual-txn-category-suggestions">
            {categorySuggestions.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        )}
      </label>

      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Notes (optional)</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          className="rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        />
      </label>

      {errorMessage && (
        <p role="alert" className="text-sm text-attention">{errorMessage}</p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="min-h-11 rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-50"
      >
        {isPending ? "Saving…" : "Add transaction"}
      </button>
    </form>
  );
}
