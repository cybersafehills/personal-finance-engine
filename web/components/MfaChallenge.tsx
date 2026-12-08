"use client";

import { useState } from "react";
import { supabaseBrowser } from "../lib/supabase-browser";
import { internalRedirectPath } from "../lib/internal-redirect";
import { AUTH_BUTTON, AUTH_INPUT, AUTH_LABEL } from "./auth/AuthStage";
import { CodeInput } from "./auth/CodeInput";

type ChallengeFactor = { id: string; name: string };

export function MfaChallenge({
  factors,
  next,
}: {
  factors: ChallengeFactor[];
  next: string;
}) {
  const [factorId, setFactorId] = useState(factors[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    const { error: verifyError } = await supabaseBrowser().auth.mfa
      .challengeAndVerify({ factorId, code });
    if (verifyError) {
      setBusy(false);
      setError(
        "That code was not accepted. Try the current code from your authenticator.",
      );
      return;
    }
    window.location.assign(internalRedirectPath(next));
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && factorId && code.length === 6) void verify();
      }}
    >
      {factors.length > 1 && (
        <label className="flex flex-col gap-2">
          <span className={AUTH_LABEL}>Authenticator</span>
          <select value={factorId} onChange={(event) => setFactorId(event.target.value)} className={AUTH_INPUT}>
            {factors.map((factor) => (
              <option key={factor.id} value={factor.id}>{factor.name}</option>
            ))}
          </select>
        </label>
      )}
      <CodeInput id="mfa-code" label="Six-digit authenticator code" length={6} value={code} onChange={setCode} autoFocus />
      {error && <p role="alert" className="text-sm text-attention">{error}</p>}
      <button type="submit" disabled={busy || !factorId || code.length < 6} className={AUTH_BUTTON}>
        {busy ? "Verifying…" : "Verify and continue"}
      </button>
      {factors.length > 1 && (
        <p className="text-center text-sm text-text-muted">
          Can&apos;t open that app? Choose another authenticator you added.
        </p>
      )}
    </form>
  );
}
