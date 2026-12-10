"use client";

import { useState, useTransition } from "react";
import { stopSharingPhotosAction } from "../../app/settings/profile/sharing-actions";

/** Profile -> stop showing your photo on payments you already shared it with. */
export function StopSharingCard({ shares }: { shares: number }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  if (shares === 0 && !message) return null;

  function stop() {
    start(async () => {
      const result = await stopSharingPhotosAction();
      setConfirming(false);
      if (result.ok) {
        setDone(true);
        setMessage("Stopped. Recipients see your initials the next time they load the page.");
      } else {
        setMessage(result.error);
      }
    });
  }

  return (
    <section aria-labelledby="photos-on-payments" className="rounded-card border border-border-subtle bg-surface p-4">
      <h2 id="photos-on-payments" className="text-base font-semibold text-text-primary">Photos on payments</h2>
      {!done && shares > 0 && (
        <>
          <p className="mt-2 text-sm text-text-muted">
            You have shared your photo on {shares} {shares === 1 ? "payment" : "payments"}. Stopping is permanent for
            those payments. Their payment history is unchanged, and new payments still ask each time.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => (confirming ? stop() : setConfirming(true))}
              className="min-h-11 rounded-control border border-border-strong px-4 text-sm font-medium text-text-primary hover:bg-background disabled:opacity-60"
            >
              {confirming ? "Yes, stop showing my photo" : "Stop showing my photo on past payments"}
            </button>
            {confirming && (
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming(false)}
                className="min-h-11 px-3 text-sm font-medium text-text-secondary hover:text-text-primary"
              >
                Cancel
              </button>
            )}
          </div>
        </>
      )}
      {message && <p role="alert" className="mt-2 text-sm text-text-secondary">{message}</p>}
    </section>
  );
}
