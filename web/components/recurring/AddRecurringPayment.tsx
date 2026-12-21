"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { RecurringFormInput } from "../../lib/recurring/recurring-display";
import { type FormWallet, RecurringPaymentForm } from "./RecurringPaymentForm";

/**
 * "Add a recurring payment": a button until asked for. Opens straight away
 * from /recurring?new=1, prefilled when it came from a transaction
 * (&from=<id>); after saving, the address goes back to plain /recurring so a
 * refresh doesn't reopen the form.
 */
export function AddRecurringPayment({
  defaultOpen,
  initial,
  wallets,
  today,
  sourceTransactionId = null,
  notBefore = null,
  fromLabel = null,
}: {
  defaultOpen: boolean;
  initial: RecurringFormInput;
  wallets: FormWallet[];
  today: string;
  sourceTransactionId?: string | null;
  notBefore?: string | null;
  /** "Made from your payment to X on 3 Dec" - shown above a prefilled form. */
  fromLabel?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [saved, setSaved] = useState(false);

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
          className="min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground"
        >
          Add a recurring payment
        </button>
        {saved && <p role="status" className="text-sm text-text-secondary">Saved. We’ll remind you before it’s due.</p>}
      </div>
    );
  }

  const close = (didSave: boolean) => {
    setOpen(false);
    setSaved(didSave);
    if (defaultOpen) router.replace("/recurring", { scroll: false });
  };

  return (
    <div className="flex flex-col gap-2">
      {fromLabel && <p className="text-sm text-text-secondary">{fromLabel}</p>}
      <RecurringPaymentForm
        mode="create"
        initial={initial}
        wallets={wallets}
        today={today}
        sourceTransactionId={sourceTransactionId}
        notBefore={notBefore}
        onDone={() => close(true)}
        onCancel={() => close(false)}
      />
    </div>
  );
}
