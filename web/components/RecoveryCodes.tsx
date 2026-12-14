"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "../lib/supabase-browser";

/** Create and count recovery codes. The codes are shown once and never stored here. */
export function RecoveryCodes() {
  const [remaining, setRemaining] = useState<number | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void supabaseBrowser().rpc("count_mfa_recovery_codes").then(({ data, error: failed }) => {
      if (active && !failed) setRemaining(data as number);
    });
    return () => {
      active = false;
    };
  }, []);

  async function generate() {
    setBusy(true);
    setError(null);
    const { data, error: failed } = await supabaseBrowser().rpc("generate_mfa_recovery_codes");
    setBusy(false);
    if (failed) {
      setError("Enter your authenticator code again before creating recovery codes.");
      return;
    }
    setCodes(data as string[]);
    setRemaining((data as string[]).length);
  }

  return (
    <div className="flex flex-col gap-3 rounded-control bg-background p-3 text-sm text-text-muted">
      <p>
        <strong className="text-text-secondary">Recovery codes:</strong>{" "}
        {remaining === null
          ? "use one if you lose your authenticator."
          : remaining === 0
          ? "you have none. Create a set so losing your phone doesn't lock you out."
          : `${remaining} unused. Creating a new set cancels the old one.`}
      </p>
      {codes && (
        <div className="flex flex-col gap-2">
          <p className="text-text-secondary">
            Save these somewhere safe, not only on this phone. They are shown once.
          </p>
          <ul className="grid grid-cols-1 gap-1 font-mono text-text-primary sm:grid-cols-2">
            {codes.map((code) => <li key={code}>{code}</li>)}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="text-attention">{error}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={generate}
        className="min-h-11 self-start rounded-control border border-border-strong px-4 text-sm text-text-secondary disabled:opacity-50"
      >
        {busy ? "Creating…" : remaining ? "Create new codes" : "Create recovery codes"}
      </button>
    </div>
  );
}
