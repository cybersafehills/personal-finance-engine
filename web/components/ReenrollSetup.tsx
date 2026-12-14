"use client";

import { useState } from "react";
import { finishReenrollment } from "../app/auth/mfa/actions";
import { AUTH_BUTTON } from "./auth/AuthStage";
import { MfaManager } from "./MfaManager";

/** Enrolment after a recovery, then on to the account. */
export function ReenrollSetup() {
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function finish() {
    const result = await finishReenrollment();
    if (result.ok) setDone(true);
    else setError(result.error);
  }

  return (
    <div className="flex flex-col gap-4">
      <MfaManager initialFactors={[]} onVerified={finish} />
      {error && <p role="alert" className="text-sm text-attention">{error}</p>}
      {done && (
        <button type="button" onClick={() => window.location.assign("/")} className={AUTH_BUTTON}>
          Continue to OneLedger
        </button>
      )}
    </div>
  );
}
