"use client";

import { useState, useTransition } from "react";
import { createLenderSummaryAction, lenderSummaryQuoteAction } from "../app/reports/lender-summary/actions";
import { type CreditQuote, describeQuote } from "../shared/credits";

// Pick 3, 6 or 12 months, see the credit cost, confirm. The service is sold only through credits,
// so with no quote (credits off), or a quote that cannot be paid, Confirm stays disabled and the
// server would refuse anyway. One client token per attempt: a double click reuses it (never
// charged twice); a failed attempt gets a fresh one, because a key whose hold was given back
// cannot be charged again.

const CHOICES = [
  { months: 3, label: "Last 3 months" },
  { months: 6, label: "Last 6 months" },
  { months: 12, label: "Last 12 months" },
] as const;

function newToken(): string {
  return globalThis.crypto.randomUUID();
}

export function LenderSummaryFlow({ initialQuote }: { initialQuote: CreditQuote | null }) {
  const [months, setMonths] = useState<3 | 6 | 12>(6);
  const [quote, setQuote] = useState<CreditQuote | null>(initialQuote);
  const [token, setToken] = useState<string>(newToken);
  const [error, setError] = useState<string | null>(null);
  const [doneId, setDoneId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const payable = quote !== null && quote.enabled &&
    quote.funding !== "insufficient" && quote.funding !== "unavailable";

  function confirm() {
    setError(null);
    setDoneId(null);
    startTransition(async () => {
      const result = await createLenderSummaryAction(months, token);
      if (result.ok) {
        setDoneId(result.id);
      } else {
        setError(result.message);
      }
      setToken(newToken());
      setQuote(await lenderSummaryQuoteAction());
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-border-subtle bg-surface p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium text-text-primary">Period</legend>
        <div className="flex flex-wrap gap-2">
          {CHOICES.map((c) => (
            <label
              key={c.months}
              className={`inline-flex min-h-11 cursor-pointer items-center rounded-control border px-3 text-sm ${
                months === c.months ? "border-accent text-text-primary" : "border-border-subtle text-text-muted"
              }`}
            >
              <input
                type="radio"
                name="lender-months"
                value={c.months}
                checked={months === c.months}
                onChange={() => setMonths(c.months)}
                className="sr-only"
              />
              {c.label}
            </label>
          ))}
        </div>
        <p className="text-xs text-text-muted">
          Whole calendar months, ending with the last complete month.
        </p>
      </fieldset>

      <p className="text-xs text-text-muted">
        Shows average monthly income, spending and net cash flow, each month&apos;s figures, opening and
        closing balances where they are recorded, and income received regularly. Transfers between your
        own wallets are not counted. It is built from the transactions recorded in OneLedger and is not
        a bank statement.
      </p>

      <div className="flex flex-col gap-2">
        <p className="text-sm text-text-primary" data-testid="lender-summary-credit-quote">
          {quote?.enabled ? describeQuote(quote) : "This isn't available yet."}{" "}
          {quote?.funding === "insufficient" && (
            <a href="/settings/credits" className="underline">See your credits</a>
          )}
        </p>
        <button
          type="button"
          onClick={confirm}
          disabled={pending || !payable}
          className="min-h-11 self-start rounded-control bg-accent px-4 text-base font-medium text-accent-foreground disabled:opacity-50"
        >
          {pending ? "Creating…" : "Create lender summary"}
        </button>
        {error && <p role="alert" className="text-sm text-attention">{error}</p>}
        {doneId && (
          <p className="text-sm text-text-primary">
            Your summary is ready.{" "}
            <a href={`/api/reports/lender-summaries/${doneId}/document`} className="font-medium text-accent underline">
              Download PDF
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
