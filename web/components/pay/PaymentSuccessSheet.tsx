"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Sheet } from "./Sheet";
import { isRecentSuccess, phaseCopy } from "../../lib/pay/phase";

const seenKey = (id: string) => `ol.pay-success-sheet.v1.${id}`;

/**
 * The pop-up for a payment that went through just now: who and how much, and
 * where to file it. A tick only for what the provider's own message confirmed;
 * a payment you marked yourself gets a neutral mark and "Marked as sent"
 * (docs/adr/0002). Not shown for an old payment opened later, and once closed it
 * stays closed in this browser.
 */
export function PaymentSuccessSheet({
  intentId,
  verified,
  updatedAt,
  amountLabel,
  recipient,
  number,
  transactionId,
}: {
  intentId: string;
  verified: boolean;
  updatedAt: string;
  amountLabel: string;
  recipient: string | null;
  number: string | null;
  /** The ledger transaction it was matched to, where a category can be chosen. */
  transactionId: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [, decide] = useTransition();

  // Decided in the browser after load, so a closed sheet never flashes up.
  useEffect(() => {
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(seenKey(intentId)) === "1";
    } catch {
      // Private browsing: it simply shows again.
    }
    if (!seen && isRecentSuccess(updatedAt, Date.now())) decide(() => setOpen(true));
  }, [intentId, updatedAt]);

  function close() {
    setOpen(false);
    try {
      window.sessionStorage.setItem(seenKey(intentId), "1");
    } catch {
      // See above.
    }
  }

  if (!open) return null;
  const copy = phaseCopy("success", { state: "successful", verified }, amountLabel, recipient);
  const rows: [string, string][] = [
    ["Status", verified ? "Confirmed by your provider" : "Marked as sent by you"],
    ["Date", new Date(updatedAt).toLocaleString()],
    ...(recipient ? [["To", recipient] as [string, string]] : []),
    ...(number ? [["Number", number] as [string, string]] : []),
  ];

  async function share() {
    const text = [`${copy.title}: ${amountLabel}`, ...rows.map(([k, v]) => `${k}: ${v}`),
      "Shared from OneLedger (not a provider receipt)."].join("\n");
    try {
      if (navigator.share) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
    } catch {
      // A dismissed share sheet is not an error.
    }
  }

  return (
    <Sheet
      title={copy.title}
      onClose={close}
      footer={(requestClose) => (
        <div className="flex gap-3">
          <button
            type="button"
            onClick={share}
            className="min-h-11 flex-1 rounded-control border border-border-subtle px-4 text-sm font-semibold text-text-primary"
          >
            Share
          </button>
          <button
            type="button"
            onClick={requestClose}
            className="min-h-11 flex-1 rounded-control bg-accent px-4 text-sm font-semibold text-accent-foreground"
          >
            Done
          </button>
        </div>
      )}
    >
      <div className="flex flex-col items-center gap-4" data-testid="success-sheet" data-verified={verified}>
        <svg
          width="72"
          height="72"
          viewBox="0 0 72 72"
          fill="none"
          stroke={verified ? "#16a34a" : "var(--text-muted)"}
          strokeWidth="4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="pay-mark-pop"
        >
          <circle cx="36" cy="36" r="30" />
          {verified
            ? <path d="M22 37l10 10 18-21" />
            : (
              <>
                <path d="M36 35a8 8 0 1 0 0-16 8 8 0 0 0 0 16" />
                <path d="M23 51a13 12 0 0 1 26 0" />
              </>
            )}
        </svg>
        <div className="flex flex-col items-center gap-1 text-center" role="status">
          <p className="text-lg font-semibold">{copy.title}</p>
          <p className="text-3xl font-semibold tabular-nums">{amountLabel}</p>
          <p className="text-sm text-text-muted">{copy.body}</p>
        </div>
        <dl className="grid w-full grid-cols-[auto_1fr] gap-x-4 gap-y-2 border-y border-border-subtle py-3 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-text-muted">{k}</dt>
              <dd className="text-right text-text-primary">{v}</dd>
            </div>
          ))}
        </dl>
        {transactionId
          ? (
            <Link
              href={`/transactions/${transactionId}`}
              className="min-h-11 self-start text-sm font-medium text-accent underline"
            >
              Add to an expense category
            </Link>
          )
          : (
            <p className="self-start text-xs text-text-muted">
              You can choose a category once this payment appears in Transactions.
            </p>
          )}
      </div>
    </Sheet>
  );
}
