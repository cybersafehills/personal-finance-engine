"use client";

import { useState } from "react";
import { completeSupportReset } from "../app/auth/mfa/actions";
import { AUTH_BUTTON } from "./auth/AuthStage";

/** Offered when Support has approved removing this account's authenticators. */
export function SupportResetNotice() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function complete() {
    setBusy(true);
    setError(null);
    const result = await completeSupportReset();
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    window.location.assign("/login?next=/settings/security&two_step=off");
  }

  return (
    <div className="flex flex-col gap-3 rounded-control border border-border-strong p-4 text-sm text-text-secondary">
      <p>
        OneLedger Support approved a reset for this account. It turns two-step
        verification off and signs you out, so you can set it up again. If you didn&apos;t ask for
        this, don&apos;t continue, and reset your password.
      </p>
      {error && <p role="alert" className="text-attention">{error}</p>}
      <button type="button" disabled={busy} onClick={complete} className={AUTH_BUTTON}>
        {busy ? "Resetting…" : "Reset two-step verification"}
      </button>
    </div>
  );
}
