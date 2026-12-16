"use client";

import { useState, useTransition } from "react";
import { completeSupportReset, sendSupportResetCode } from "../app/auth/mfa/actions";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "./auth/AuthStage";

/** Offered when Support has approved removing this account's authenticators. */
export function SupportResetNotice() {
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const result = await sendSupportResetCode();
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.error);
  }

  function complete() {
    setBusy(true);
    setError(null);
    // Success redirects from the server, so only a failure comes back.
    startTransition(async () => {
      const result = await completeSupportReset(code);
      if (result && !result.ok) {
        setBusy(false);
        setError(result.error);
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-control border border-border-strong p-4 text-sm text-text-secondary"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && code.trim()) complete();
      }}
    >
      <p>
        OneLedger Support approved a reset for this account. It turns two-step
        verification off and signs you out, so you can set it up again. We email
        a code to your address first. If you didn&apos;t ask for this, don&apos;t
        continue, and reset your password.
      </p>
      {error && <p role="alert" className="text-attention">{error}</p>}
      {sent && (
        <label className="flex flex-col gap-2">
          <span className={AUTH_LABEL}>Code from the email</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            className={AUTH_INPUT}
          />
        </label>
      )}
      {sent && (
        <button type="submit" disabled={busy || !code.trim()} className={AUTH_BUTTON}>
          {busy ? "Resetting…" : "Reset two-step verification"}
        </button>
      )}
      <button
        type="button"
        disabled={busy}
        onClick={send}
        className={sent ? `min-h-11 ${AUTH_LINK}` : AUTH_BUTTON}
      >
        {sent ? "Send another code" : "Email me a code"}
      </button>
    </form>
  );
}
