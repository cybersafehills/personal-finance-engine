"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import {
  deleteRecurringAction,
  type RecurringActionResult,
  setRecurringPausedAction,
  settleRecurringAction,
  undoRecurringMatchAction,
} from "../../app/recurring/actions";
import { InsightAmount } from "../insights/InsightAmount";
import { formatMoney } from "../../lib/insights/insights-facts";
import { formFromRow, payNowHref, type RecurringRow, shortDate } from "../../lib/recurring/recurring-display";
import { dueState, dueText, scheduleLabel } from "../../shared/recurrence";
import { type FormWallet, RecurringPaymentForm } from "./RecurringPaymentForm";

const primary =
  "min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-60";
const secondary =
  "min-h-11 rounded-control border border-border-subtle bg-background px-4 py-2.5 text-sm font-medium text-text-primary disabled:opacity-60";
const quiet = "min-h-11 rounded-control px-3 py-2.5 text-sm font-medium text-text-secondary disabled:opacity-60";

function amountText(r: RecurringRow): string {
  let money: string;
  try {
    money = formatMoney(BigInt(r.amountMinor), r.currency);
  } catch {
    money = `${r.amountMinor} ${r.currency}`;
  }
  return r.amountVaries ? `About ${money}` : money;
}

/** One recurring payment, with Paid / Skip this one, Edit, Pause and Delete. */
export function RecurringPaymentCard({
  row,
  wallets,
  walletName,
  today,
  canPay = false,
}: {
  row: RecurringRow;
  wallets: FormWallet[];
  walletName: string | null;
  today: string;
  /** Paying from OneLedger is switched on for this Space (Pay now leads somewhere). */
  canPay?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const headingId = useId();

  const schedule = { anchorDate: row.anchorDate, cadence: row.cadence, intervalCount: row.intervalCount };
  const income = row.direction === "in";
  const payHref = canPay ? payNowHref(row) : null;
  const overdue = row.status === "active" && dueState(row.nextDueDate, today).state === "overdue";
  const dueSoon = row.status === "active" && ["today", "tomorrow"].includes(dueState(row.nextDueDate, today).state);

  function run(fn: () => Promise<RecurringActionResult>) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) setError(res.error);
    });
  }

  if (editing) {
    return (
      <RecurringPaymentForm
        mode="edit"
        initial={formFromRow(row)}
        wallets={wallets}
        today={today}
        paymentId={row.id}
        stored={{ ...schedule, nextDueDate: row.nextDueDate, lastSettledOn: row.lastSettledOn }}
        onDone={() => setEditing(false)}
        onCancel={() => setEditing(false)}
      />
    );
  }

  return (
    <article
      id={`recurring-${row.id}`}
      aria-labelledby={headingId}
      className={`flex scroll-mt-24 flex-col gap-3 rounded-card border bg-surface p-4 ${
        overdue ? "border-attention" : "border-border-subtle"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={headingId} className="truncate text-base font-semibold text-text-primary">{row.name}</h3>
          <p className="text-sm text-text-secondary">
            {scheduleLabel(schedule)}
            {walletName ? ` · ${walletName}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-base font-semibold">
            <InsightAmount
              text={`${income ? "+" : ""}${amountText(row)}`}
              tone={income ? "positive" : "neutral"}
            />
          </p>
          <p className="text-xs text-text-muted">{income ? "coming in" : "going out"}</p>
        </div>
      </div>

      <p className="text-sm">
        {row.status === "active" && (
          <span
            className={overdue
              ? "font-semibold text-attention"
              : dueSoon
              ? "font-semibold text-text-primary"
              : "text-text-secondary"}
          >
            {dueText(row.nextDueDate, today, row.direction)}
            {overdue && ` (was due ${shortDate(row.nextDueDate, today)})`}
          </span>
        )}
        {row.status === "paused" && (
          <span className="text-text-secondary">Paused. No reminders until you resume it.</span>
        )}
        {row.status === "ended" && (
          <span className="text-text-secondary">
            Ended{row.endsOn ? ` on ${shortDate(row.endsOn, today)}` : ""}.
          </span>
        )}
      </p>
      {row.settledByMatch && row.lastSettledOn && (
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-secondary">
          <span>
            {income ? "Marked received" : "Marked paid"} for {shortDate(row.lastSettledOn, today)}: a matching
            {income ? " payment came in" : " payment went out"}.
          </span>
          <button
            type="button"
            disabled={pending}
            className="min-h-11 font-medium text-text-primary underline disabled:opacity-60"
            onClick={() => run(() => undoRecurringMatchAction(row.id))}
          >
            That wasn’t it<span className="sr-only">{" "}for {row.name}</span>
          </button>
        </p>
      )}
      {row.note && <p className="text-sm text-text-muted">{row.note}</p>}

      {error && <p role="alert" className="text-sm text-attention">{error}</p>}

      {confirmDelete
        ? (
          <div className="flex flex-col gap-2 rounded-control bg-background p-3" role="group" aria-label="Confirm delete">
            <p className="text-sm text-text-primary">
              Delete {row.name}? Its reminders stop and it can’t be brought back.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={pending}
                className="min-h-11 rounded-control bg-attention px-4 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-60"
                onClick={() => run(() => deleteRecurringAction(row.id))}
              >
                {pending ? "Deleting…" : "Yes, delete"}
              </button>
              <button type="button" disabled={pending} className={quiet} onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </div>
          </div>
        )
        : (
          <div className="flex flex-wrap gap-2">
            {row.status === "active" && (
              <>
                {payHref && (
                  // Prepares the payment for the person to send; it is marked Paid only when they say so.
                  <Link href={payHref} className={`${primary} inline-flex items-center`}>
                    Pay now<span className="sr-only">{" "}{row.name}</span>
                  </Link>
                )}
                <button
                  type="button"
                  disabled={pending}
                  className={payHref ? secondary : primary}
                  onClick={() => run(() => settleRecurringAction(row.id, row.nextDueDate, "paid"))}
                >
                  {income ? "Received" : "Paid"}
                  <span className="sr-only">{" "}{row.name}</span>
                </button>
                <button
                  type="button"
                  disabled={pending}
                  className={secondary}
                  onClick={() => run(() => settleRecurringAction(row.id, row.nextDueDate, "skipped"))}
                >
                  Skip this one
                </button>
              </>
            )}
            <button type="button" disabled={pending} className={quiet} onClick={() => setEditing(true)}>
              Edit<span className="sr-only">{" "}{row.name}</span>
            </button>
            {row.status === "active" && (
              <button
                type="button"
                disabled={pending}
                className={quiet}
                onClick={() => run(() => setRecurringPausedAction(row.id, true))}
              >
                Pause
              </button>
            )}
            {row.status === "paused" && (
              <button
                type="button"
                disabled={pending}
                className={secondary}
                onClick={() => run(() => setRecurringPausedAction(row.id, false))}
              >
                Resume
              </button>
            )}
            <button type="button" disabled={pending} className={quiet} onClick={() => setConfirmDelete(true)}>
              Delete<span className="sr-only">{" "}{row.name}</span>
            </button>
          </div>
        )}
    </article>
  );
}
