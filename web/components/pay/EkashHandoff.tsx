"use client";

import { useState } from "react";
import { detectDialerCapability } from "../../lib/ussd/capability";

export type EkashPanel = {
  /** The code to show; for Airtel, the menu code. */
  display: string;
  telHref: string;
  /** Airtel only: what to enter inside the menu. */
  steps?: string;
};

/**
 * The code for a transfer OneLedger keeps no draft of: shown to be checked,
 * then dialled (on a phone) or copied. Rendered only after a tap on the form,
 * so reading the browser here cannot cause a hydration mismatch.
 */
export function EkashHandoff({
  panel,
  caution,
  handedOff,
  onHandedOff,
}: {
  panel: EkashPanel;
  caution: string | null;
  /** True once it was dialled or copied: the amount has been cleared. */
  handedOff: boolean;
  onHandedOff: () => void;
}) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const canDial = detectDialerCapability(navigator.userAgent).canAttemptDialer;

  async function copy() {
    try {
      await navigator.clipboard.writeText(panel.display);
      setCopied("yes");
      onHandedOff();
    } catch {
      setCopied("failed");
    }
  }

  return (
    <section
      aria-label={panel.steps ? "Airtel Money steps" : "Your eKash code"}
      className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface p-4"
    >
      <p className="break-all text-center font-mono text-lg font-semibold text-text-primary">
        {panel.display}
      </p>
      {panel.steps && <p className="text-sm text-text-secondary">{panel.steps}</p>}
      <p className="text-sm text-text-secondary">
        Check the receiver and amount. You approve it with your own PIN on your phone.
        {!canDial && " Dial this code on the phone with the SIM you are paying from."}
      </p>
      {caution && <p className="text-xs text-text-muted">{caution}</p>}
      <div className="flex flex-wrap gap-2">
        {canDial && !handedOff && (
          <a
            href={panel.telHref}
            // After the tap has finished: removing the link mid-click would cancel the dial.
            onClick={() => setTimeout(onHandedOff, 300)}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-control bg-accent px-5 text-sm font-semibold text-accent-foreground"
          >
            Open phone dialer
          </a>
        )}
        <button
          type="button"
          onClick={copy}
          className="min-h-11 flex-1 rounded-control border border-border-subtle px-5 text-sm font-semibold text-accent"
        >
          Copy code
        </button>
      </div>
      {copied && (
        <p className="text-sm text-text-secondary" role="status">
          {copied === "yes" ? "Code copied." : "Couldn't copy. Type the code into your phone."}
        </p>
      )}
      {handedOff && (
        <p className="text-sm font-medium text-attention" role="status">
          Check your messages before sending again, so you don&apos;t pay twice. OneLedger shows
          this payment once your provider&apos;s message is recorded.
        </p>
      )}
    </section>
  );
}
