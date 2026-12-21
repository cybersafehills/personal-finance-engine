"use client";

import { useEffect, useState, useTransition } from "react";
import {
  assessmentCreditQuoteAction,
  createAssessmentAction,
} from "../app/reports/assessment/actions";
import { type CreditQuote, describeQuote } from "../shared/credits";
import type { AssessmentRecord } from "../lib/ai/assessment";
import { AiAssessmentCard } from "./AiAssessmentCard";

function newToken(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * Shows the credit cost, then asks for confirmation before requesting an assessment. The client
 * token is kept for a confirmed request, so a double submit is charged and generated once, and
 * replaced after any finished attempt, because a token whose charge was given back can't be reused.
 */
export function AiAssessmentFlow({ disclaimer }: { disclaimer: string }) {
  const [quote, setQuote] = useState<CreditQuote | null>(null);
  const [quoteLoaded, setQuoteLoaded] = useState(false);
  const [token, setToken] = useState<string>(newToken);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AssessmentRecord | null>(null);
  const [isRunning, startRun] = useTransition();

  function refreshQuote() {
    assessmentCreditQuoteAction()
      .then(setQuote)
      .catch(() => setQuote(null))
      .finally(() => setQuoteLoaded(true));
  }
  useEffect(refreshQuote, []);

  // Sold only through credits: with credits off (no quote) or not payable, there is nothing to confirm.
  const blocked = !quote || !quote.enabled || quote.funding === "insufficient" || quote.funding === "unavailable";

  function onConfirm() {
    setError(null);
    startRun(async () => {
      let r;
      try {
        r = await createAssessmentAction({ clientToken: token });
      } catch {
        // No answer came back: keep the token, so a retry is the same request and is never charged twice.
        setError("We couldn't reach OneLedger. Please try again.");
        return;
      }
      setToken(newToken());
      setConfirming(false);
      if (r.ok) setResult(r.assessment);
      else setError(r.message);
      refreshQuote();
    });
  }

  return (
    <div className="flex flex-col gap-4 rounded-card border border-border-subtle bg-surface p-4">
      <p className="text-sm text-text-primary">
        OneLedger&apos;s AI reads the totals recorded in this Space for the last 30 days (money in, money
        out, fees, your top category names and how they compare with the 30 days before) and writes a
        short assessment. Its answer is checked against those recorded figures, and one that doesn&apos;t
        pass is discarded and not charged. Who you paid and individual transactions are not sent to
        the AI.
      </p>
      <p className="text-xs text-text-muted">{disclaimer}</p>

      {!quoteLoaded
        ? <p className="text-sm text-text-muted">Checking the cost…</p>
        : quote?.enabled
        ? (
          <p className="text-sm text-text-primary" data-testid="assessment-credit-quote">
            {describeQuote(quote)}{" "}
            {quote.funding === "insufficient" && <a href="/settings/credits" className="underline">See your credits</a>}
          </p>
        )
        : <p className="text-sm text-text-muted">This isn&apos;t available yet.</p>}

      {confirming
        ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onConfirm}
              disabled={isRunning || blocked}
              className="min-h-11 rounded-control bg-accent px-4 text-base font-medium text-accent-foreground disabled:opacity-50"
            >
              {isRunning ? "Writing your assessment…" : "Confirm"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={isRunning}
              className="min-h-11 rounded-control border border-border-subtle px-4 text-base text-text-primary disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        )
        : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={blocked}
            className="min-h-11 self-start rounded-control bg-accent px-4 text-base font-medium text-accent-foreground disabled:opacity-50"
          >
            Assess my finances
          </button>
        )}

      {error && <p role="alert" className="rounded-control border border-attention/30 bg-attention-bg px-3 py-2 text-sm text-attention">{error}</p>}
      {result && <AiAssessmentCard assessment={result} disclaimer={disclaimer} />}
    </div>
  );
}
