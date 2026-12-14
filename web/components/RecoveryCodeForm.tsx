"use client";

import { useState, useTransition } from "react";
import { redeemRecoveryCode } from "../app/auth/mfa/actions";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL, AUTH_LINK } from "./auth/AuthStage";

/** The way in for someone without their authenticator app. */
export function RecoveryCodeForm({ supportEmail }: { supportEmail: string | null }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`min-h-11 text-sm ${AUTH_LINK}`}>
        Lost your authenticator?
      </button>
    );
  }

  function submit() {
    setBusy(true);
    setError(null);
    // Success redirects from the server, so only a failure comes back.
    startTransition(async () => {
      const result = await redeemRecoveryCode(code);
      if (result && !result.ok) {
        setBusy(false);
        setError(result.error);
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-3 border-t border-border-subtle pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && code.trim()) submit();
      }}
    >
      <label className="flex flex-col gap-2">
        <span className={AUTH_LABEL}>Recovery code</span>
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={32}
          placeholder="xxxx-xxxx-xxxx-xxxx"
          className={AUTH_INPUT}
        />
      </label>
      {error && <p role="alert" className="text-sm text-attention">{error}</p>}
      <button type="submit" disabled={busy || !code.trim()} className={AUTH_BUTTON}>
        {busy ? "Checking…" : "Use recovery code"}
      </button>
      <p className="text-center text-sm text-text-muted">
        This turns two-step verification off and signs you out, so you can sign in and set it up again. No codes left?{" "}
        {supportEmail
          ? <a className={AUTH_LINK} href={`mailto:${supportEmail}`}>Ask Support to reset it</a>
          : "Ask OneLedger Support to reset it."}
      </p>
    </form>
  );
}
