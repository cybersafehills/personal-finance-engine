"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmPhoneCode, requestPhoneCode, updatePhoneNumber } from "../../app/settings/phone-numbers/actions";

type Phone = { id: string; display: string; isPrimary: boolean };

const field =
  "w-full min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-base text-text-primary";
const primaryButton =
  "min-h-11 rounded-control bg-accent px-4 text-sm font-semibold text-accent-foreground disabled:opacity-50";
const textButton = "min-h-11 rounded-control px-2 text-sm font-medium text-text-secondary underline underline-offset-4";

/** Add a number by text-message code, choose the one used for transactions, remove one. */
export function PhoneNumbersManager({ phones }: { phones: Phone[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(phones.length === 0);
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<{ id: string; display: string } | null>(null);
  const [code, setCode] = useState("");
  /** The number just verified that isn't the primary one: ask whether it should be. */
  const [askPrimary, setAskPrimary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (work: () => Promise<void>) => {
    setError(null);
    start(async () => {
      try {
        await work();
      } catch {
        setError("Something went wrong. Try again.");
      }
    });
  };

  const send = () =>
    run(async () => {
      const res = await requestPhoneCode(phone);
      if (!res.ok) return setError(res.error);
      setChallenge({ id: res.challengeId, display: res.display });
      setCode("");
    });

  const confirm = () =>
    run(async () => {
      const res = await confirmPhoneCode(challenge!.id, code);
      if (!res.ok) return setError(res.error);
      setChallenge(null);
      setAdding(false);
      setPhone("");
      setAskPrimary(res.isPrimary ? null : res.phoneId);
      router.refresh();
    });

  const change = (action: "primary" | "remove", id: string) =>
    run(async () => {
      const res = await updatePhoneNumber(action, id);
      if (!res.ok) return setError(res.error);
      setAskPrimary(null);
      router.refresh();
    });

  const primary = phones.find((p) => p.isPrimary);

  return (
    <div className="flex flex-col gap-4">
      {phones.length > 0 && (
        <ul className="flex flex-col gap-2">
          {phones.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border-subtle bg-surface p-4">
              <span>
                <span className="block text-sm font-medium tabular-nums text-text-primary">{p.display}</span>
                <span className="text-xs text-text-muted">{p.isPrimary ? "Primary · used for your transactions" : "Verified"}</span>
              </span>
              <span className="flex gap-2">
                {!p.isPrimary && (
                  <button type="button" disabled={pending} onClick={() => change("primary", p.id)} className={textButton}>
                    Make primary
                  </button>
                )}
                <button type="button" disabled={pending} onClick={() => change("remove", p.id)} className={textButton} aria-label={`Remove ${p.display}`}>
                  Remove
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}

      {primary && phones.length === 1 && !adding && (
        <p className="text-sm text-text-secondary">
          This is the phone you&apos;ll make transactions from. If you use another one too, add it below.
        </p>
      )}

      {askPrimary && (
        <div className="rounded-card border border-border-subtle bg-surface p-4" role="status">
          <p className="text-sm text-text-primary">
            Will you make your transactions from this new number instead of {primary?.display ?? "your current one"}?
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={pending} onClick={() => change("primary", askPrimary)} className={primaryButton}>
              Yes, make it primary
            </button>
            <button type="button" onClick={() => setAskPrimary(null)} className={textButton}>
              No, keep {primary?.display ?? "the current one"}
            </button>
          </div>
        </div>
      )}

      {adding && !challenge && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-text-secondary">Mobile number</span>
            <input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="078 812 3456" className={field} required />
            <span className="text-xs text-text-muted">The phone you pay with. We text it a code to check it&apos;s yours.</span>
          </label>
          <button type="submit" disabled={pending} className={primaryButton}>{pending ? "Sending…" : "Send code"}</button>
        </form>
      )}

      {challenge && (
        <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium text-text-secondary">Code sent to {challenge.display}</span>
            <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} className={field} required />
          </label>
          <button type="submit" disabled={pending} className={primaryButton}>{pending ? "Checking…" : "Verify"}</button>
          <div className="flex gap-2">
            <button type="button" disabled={pending} onClick={send} className={textButton}>Send again</button>
            <button type="button" onClick={() => { setChallenge(null); setError(null); }} className={textButton}>Change number</button>
          </div>
        </form>
      )}

      {!adding && !challenge && phones.length < 3 && (
        <button type="button" onClick={() => setAdding(true)} className={`${textButton} self-start`}>
          Add another number
        </button>
      )}

      {error && <p role="alert" className="text-sm text-attention">{error}</p>}
    </div>
  );
}
