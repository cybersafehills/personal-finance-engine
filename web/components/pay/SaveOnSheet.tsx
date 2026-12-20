"use client";

import { Sheet } from "./Sheet";
import { SplitOfferCard } from "./SplitOfferCard";
import type { SplitOffer } from "../../lib/pay/splits/offer";
import { fill, formatRwf } from "../../lib/pay/splits/format";
import { messages } from "../../lib/ussd/messages";

const ts = messages().pay.splits;

/** One readable line above the button. It opens the full choice and never acts on its own. */
export function SaveOnBanner({ offer, onOpen }: { offer: SplitOffer; onOpen: () => void }) {
  const capacity = offer.kind === "capacity";
  const title = capacity ? ts.capacityTitle : ts.savingTitle;
  const n = offer.parts.length;
  const detail = capacity
    ? `Can go as ${n} transfers.`
    : `Save about ${formatRwf(offer.savingsMinor ?? "0")} RWF in fees as ${n} parts.`;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-haspopup="dialog"
      className="flex min-h-14 w-full items-center justify-between gap-3 rounded-card border-2 border-accent bg-accent-bg px-4 py-2 text-left"
    >
      <span className="flex flex-col">
        <span className="text-sm font-semibold text-text-primary">{title}</span>
        <span className="text-xs text-text-secondary">{detail}</span>
      </span>
      <span aria-hidden="true" className="text-accent">▲</span>
    </button>
  );
}

/**
 * The whole suggestion, with room to read it. Closing it changes nothing about
 * the payment. "Send as one" exists only where one transfer is possible: never
 * above the network's limit.
 */
export function SaveOnSheet({
  offer,
  busy,
  problem,
  onAccept,
  onSendOne,
  onClose,
}: {
  offer: SplitOffer;
  busy: boolean;
  problem: string | null;
  onAccept: () => void;
  onSendOne?: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet
      title={offer.kind === "capacity" ? ts.capacityTitle : ts.savingTitle}
      onClose={onClose}
      busy={busy}
      footer={(close) => (
        <>
          {onSendOne && (
            <button
              type="button"
              onClick={onSendOne}
              disabled={busy}
              className="min-h-11 rounded-control border border-border-subtle px-4 text-sm font-semibold text-text-primary disabled:opacity-50"
            >
              {fill(ts.keepOne, {})}
            </button>
          )}
          <button
            type="button"
            onClick={close}
            disabled={busy}
            className="min-h-11 rounded-control px-4 text-sm font-medium text-text-secondary hover:bg-background disabled:opacity-50"
          >
            Back
          </button>
        </>
      )}
    >
      <SplitOfferCard offer={offer} pending={busy} onAccept={onAccept} />
      {problem && <p className="mt-3 text-sm text-attention" role="alert">{problem}</p>}
    </Sheet>
  );
}
