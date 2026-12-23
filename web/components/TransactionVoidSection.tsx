"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { restoreTransactionAction, voidTransactionAction } from "../app/transactions/[id]/actions";
import { formatFullDateTime } from "../lib/format";
import { VOID_REASONS, voidReasonLabel } from "../lib/transaction-void-rules";
import type { TransactionVoidState } from "../lib/transaction-void";

/**
 * "Remove this entry": the transaction is kept as a record but leaves every
 * total, and can be put back. Shows the Voided state, with who, when and why.
 */
export function TransactionVoidSection({
  transactionId,
  state,
}: {
  transactionId: string;
  state: TransactionVoidState;
}) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<string>(VOID_REASONS[0].value);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const { canChange, voided } = state;

  function run(work: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await work().catch(() => null);
      if (result?.ok) {
        setAsking(false);
        router.refresh();
      } else {
        setError(result?.error ?? "The connection dropped. Reload this page to see whether it changed.");
      }
    });
  }

  const alert = error && <p role="alert" className="text-sm text-attention">{error}</p>;
  const plain =
    "flex min-h-11 items-center justify-center rounded-control border border-border-strong bg-surface px-4 text-sm font-medium text-text-primary disabled:opacity-50";

  if (voided) {
    return (
      <section
        aria-label="Voided"
        className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface p-4"
      >
        <div role="status">
          <p className="text-base font-semibold text-text-primary">Voided</p>
          <p className="mt-1 text-sm text-text-secondary">
            Kept as a record, but left out of every balance, budget and report.
          </p>
          <p className="mt-1 text-sm text-text-muted">
            {voidReasonLabel(voided.reason)}. Removed {voided.by ? `by ${voided.by} ` : ""}on{" "}
            {formatFullDateTime(voided.at)}.
          </p>
        </div>
        {canChange && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href={`/transactions/new?from=${encodeURIComponent(transactionId)}`} className={plain}>
              Add it again, corrected
            </Link>
            <button
              type="button"
              disabled={pending}
              onClick={() => run(() => restoreTransactionAction(transactionId))}
              className={plain}
            >
              {pending ? "Putting it back…" : "Put it back"}
            </button>
          </div>
        )}
        {alert}
      </section>
    );
  }

  if (!canChange) return null;
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={plain}>
        Remove this entry
      </button>
    );
  }
  return (
    <section
      aria-label="Remove this entry"
      className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface p-4"
    >
      <div>
        <p className="text-base font-semibold text-text-primary">Remove this entry?</p>
        <p className="mt-1 text-sm text-text-secondary">
          It leaves your balance, budgets and reports. It stays on record as voided, and you can put it
          back. Statements you already made do not change. No money moves.
        </p>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-text-secondary">Why?</span>
        <select
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-sm text-text-primary"
        >
          {VOID_REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => voidTransactionAction(transactionId, reason))}
          className="min-h-11 rounded-control bg-accent px-4 text-sm font-medium text-accent-foreground disabled:opacity-50"
        >
          {pending ? "Removing…" : "Remove it"}
        </button>
        <button type="button" disabled={pending} onClick={() => setAsking(false)} className={plain}>
          Keep it
        </button>
      </div>
      {alert}
    </section>
  );
}
