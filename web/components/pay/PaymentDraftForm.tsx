"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createDraftIntent, saveMeter } from "../../app/pay/assisted-actions";
import { messages } from "../../lib/ussd/messages";
import { isSupportedCurrency } from "../../lib/money";
import { readTypedAmount, typedAmount } from "../../lib/typed-amount";
import {
  guessProvider,
  normalizeRwandaMsisdn,
  providerNetworkForAccount,
} from "../../lib/pay/phone";

const t = messages().pay.assisted;

type PaymentType =
  | "pay_bill"
  | "buy_electricity"
  | "buy_airtime"
  | "government";

type Account = { id: string; name: string; provider: string; currency: string };
type Budget = { id: string; name: string; status: string };
type TrustedRecipient = {
  id: string;
  display_name: string;
  kind: string;
  normalized_msisdn: string | null;
  merchant_code: string | null;
  trust_status: string;
};
type RecentRecipient = { name: string; msisdn_masked: string | null; kind: string | null };

const field =
  "w-full rounded-control border border-border-subtle bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent";
const labelText = "mb-1 block text-sm font-medium text-text-secondary";

const NEEDS_BILL_REF: PaymentType[] = ["pay_bill"];
const NEEDS_GOV_REF: PaymentType[] = ["government"];

export function PaymentDraftForm({
  type,
  accounts,
  budgets,
  trustedRecipients,
  recentRecipients,
  meters,
  phones,
  canVerifyPhone,
  defaults,
}: {
  /** People and merchants use ReceiverPaymentForm instead. */
  type: PaymentType;
  accounts: Account[];
  budgets: Budget[];
  trustedRecipients: TrustedRecipient[];
  recentRecipients: RecentRecipient[];
  meters: { id: string; name: string; meter: string; isDefault: boolean }[];
  phones: { id: string; msisdn: string; display: string; isPrimary: boolean }[];
  canVerifyPhone: boolean;
  defaults: {
    accountId?: string;
    budgetId?: string;
    recipientId?: string;
    recipientName?: string;
    msisdn?: string;
    billingReference?: string;
  };
}) {
  const router = useRouter();
  // One key per mounted form, so a double-submit dedupes into a single
  // intent (the Phase N RPC is idempotent on it). Used only in the
  // submit handler, never rendered - no hydration concern.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accountId, setAccountId] = useState(defaults.accountId ?? accounts[0]?.id ?? "");
  const [recipientId, setRecipientId] = useState(defaults.recipientId ?? "");
  const [recipientName, setRecipientName] = useState(defaults.recipientName ?? "");
  const [msisdn, setMsisdn] = useState(defaults.msisdn ?? "");
  const isAirtime = type === "buy_airtime";
  const isElectricity = type === "buy_electricity";
  // The code for yourself tops up the SIM that dials, which is an MTN one here:
  // a primary number on another network cannot be that SIM.
  const primary = phones.find((p) => p.isPrimary && guessProvider(p.msisdn) === "mtn");
  // A link naming somebody else's number opens on "Someone else".
  const [forSelf, setForSelf] = useState(
    !defaults.recipientId &&
      !defaults.msisdn,
  );
  const [meterId, setMeterId] = useState(
    meters.find((m) => m.id === defaults.recipientId)?.id ?? meters.find((m) => m.isDefault)?.id ?? meters[0]?.id ?? "",
  );
  const [meterNumber, setMeterNumber] = useState("");
  const [meterName, setMeterName] = useState("");
  const [keepMeter, setKeepMeter] = useState(true);
  const [mainMeter, setMainMeter] = useState(meters.length === 0);
  const meter = meters.find((m) => m.id === meterId);
  const [billingReference, setBillingReference] = useState(defaults.billingReference ?? "");
  const [governmentReference, setGovernmentReference] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState("");
  const [budgetId, setBudgetId] = useState(defaults.budgetId ?? "");
  const phoneRecipients = trustedRecipients.filter((r) => r.kind === "phone");
  const selectedRecipient = phoneRecipients.find((r) => r.id === recipientId);
  const effectiveMsisdn = forSelf ? "" : selectedRecipient?.normalized_msisdn ?? msisdn;
  const norm = normalizeRwandaMsisdn(effectiveMsisdn);

  const account = accounts.find((a) => a.id === accountId);
  const currency = account?.currency ?? "RWF";

  // These are dialled on the paying SIM, so the paying account's network counts.
  const providerGuess = providerNetworkForAccount(account?.provider);

  function parsedAmountMinor(): number | null {
    if (!isSupportedCurrency(currency)) return null;
    const read = readTypedAmount(amount, currency);
    return read.ok && read.minor > 0n && read.minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(read.minor) : null;
  }

  function buildDraft(amountMinor: number) {
    return {
      paymentType: type,
      sourceAccountId: accountId || undefined,
      provider: providerGuess ?? undefined,
      amountMinor,
      recipientName: isAirtime
        ? forSelf ? "This phone" : selectedRecipient?.display_name || recipientName.trim() || undefined
        : isElectricity
        ? meter?.name || meterName.trim() || undefined
        : trustedRecipients.find((r) => r.id === recipientId)?.display_name || recipientName.trim() || undefined,
      // No number means "this phone", which dials the code for yourself.
      recipientMsisdn: isAirtime ? effectiveMsisdn.trim() || undefined : undefined,
      meterNumber: isElectricity ? meter?.meter ?? (meterNumber.trim() || undefined) : undefined,
      billingReference: NEEDS_BILL_REF.includes(type)
        ? billingReference.trim() || undefined
        : undefined,
      governmentReference: NEEDS_GOV_REF.includes(type)
        ? governmentReference.trim() || undefined
        : undefined,
      note: note.trim() || undefined,
      category: category.trim() || undefined,
      budgetId: budgetId || undefined,
      trustedRecipientId: isAirtime
        ? (!forSelf && recipientId) || undefined
        : isElectricity ? meterId || undefined : recipientId || undefined,
      idempotencyKey,
    };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);

    const amountMinor = parsedAmountMinor();
    if (amountMinor === null) {
      const invalid = "Enter an amount greater than zero.";
      const typed = isSupportedCurrency(currency) ? typedAmount(amount, currency, invalid) : null;
      setError(typed && !typed.ok ? typed.error : invalid);
      return;
    }

    if (isAirtime && !forSelf && !norm.normalized) {
      setError("Enter the receiver's mobile number.");
      return;
    }

    setPending(true);
    let savedMeterId: string | undefined;
    if (isElectricity && !meter && keepMeter) {
      const saved = await saveMeter({ meterNumber, name: meterName, makeDefault: mainMeter });
      if (!saved.ok) {
        setPending(false);
        setError(saved.error);
        return;
      }
      savedMeterId = saved.id;
    }
    const draft = buildDraft(amountMinor);
    const res = await createDraftIntent(
      savedMeterId ? { ...draft, trustedRecipientId: savedMeterId } : draft,
    );
    setPending(false);

    if (!res.ok) {
      setError(res.error);
      return;
    }
    router.push(`/pay/${res.id}`);
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {accounts.length > 0 && (
        <label>
          <span className={labelText}>{t.sourceAccount}</span>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className={field}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} · {a.currency}
              </option>
            ))}
          </select>
        </label>
      )}

      {isAirtime && (
        <fieldset className="flex flex-col gap-2">
          <legend className={labelText}>Who is the airtime for?</legend>
          <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
            <input type="radio" name="airtime-for" checked={forSelf} onChange={() => setForSelf(true)} />
            This phone (the SIM that dials)
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
            <input type="radio" name="airtime-for" checked={!forSelf} onChange={() => setForSelf(false)} />
            Another number
          </label>
          {forSelf && !primary && canVerifyPhone && (
            <p className="text-xs text-text-muted">
              <Link href="/settings/phone-numbers" className="font-medium text-accent">Add your mobile number</Link>{" "}
              so it shows here.
            </p>
          )}
          {!forSelf && (
            <>
              {(phoneRecipients.length > 0 || phones.length > 0) && (
                <select
                  value={recipientId}
                  onChange={(e) => {
                    const own = phones.find((p) => p.id === e.target.value);
                    setRecipientId(own ? "" : e.target.value);
                    if (own) {
                      setMsisdn(own.msisdn);
                      setRecipientName("My other number");
                    }
                  }}
                  className={field}
                  aria-label="Choose a saved number"
                >
                  <option value="">A new number…</option>
                  {phones.map((p) => (
                    <option key={p.id} value={p.id}>{p.isPrimary ? "My primary number" : "My other number"} · {p.display}</option>
                  ))}
                  {phoneRecipients.map((r) => (
                    <option key={r.id} value={r.id}>{r.display_name}</option>
                  ))}
                </select>
              )}
              {!recipientId && (
                <>
                  <input
                    type="tel"
                    inputMode="tel"
                    value={msisdn}
                    onChange={(e) => setMsisdn(e.target.value)}
                    placeholder="Receiver's number, e.g. 0781234567"
                    aria-label="Receiver's number"
                    className={field}
                  />
                  <input
                    type="text"
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Name (optional)"
                    aria-label="Receiver's name"
                    className={field}
                  />
                </>
              )}
              {recentRecipients.length > 0 && !recipientId && (
                <div className="flex flex-wrap gap-1.5">
                  {recentRecipients.map((r, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => setRecipientName(r.name)}
                      className="rounded-full border border-border-subtle px-2.5 py-1 text-xs text-text-secondary hover:bg-background"
                    >
                      {r.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </fieldset>
      )}

      {isElectricity && (
        <fieldset className="flex flex-col gap-2">
          <legend className={labelText}>Meter</legend>
          {meters.length > 0 && (
            <select value={meterId} onChange={(e) => setMeterId(e.target.value)} className={field} aria-label="Saved meter">
              {meters.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.meter}{m.isDefault ? " (main)" : ""}
                </option>
              ))}
              <option value="">Another meter…</option>
            </select>
          )}
          {meter && !meter.isDefault && (
            <button
              type="button"
              onClick={async () => {
                const res = await saveMeter({ meterNumber: meter.meter, makeDefault: true });
                if (!res.ok) return setError(res.error);
                router.refresh();
              }}
              className="min-h-11 self-start text-sm font-medium text-accent"
            >
              Make this my main meter
            </button>
          )}
          {!meter && (
            <>
              <input
                type="text"
                inputMode="numeric"
                value={meterNumber}
                onChange={(e) => setMeterNumber(e.target.value)}
                placeholder="Meter number"
                aria-label="Meter number"
                className={field}
                required
              />
              <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
                <input type="checkbox" checked={keepMeter} onChange={(e) => setKeepMeter(e.target.checked)} />
                Remember this meter
              </label>
              {keepMeter && (
                <>
                  <input
                    type="text"
                    value={meterName}
                    onChange={(e) => setMeterName(e.target.value)}
                    placeholder="Name it, e.g. Home (optional)"
                    aria-label="Meter name"
                    className={field}
                  />
                  {meters.length > 0 && (
                    <label className="flex min-h-11 items-center gap-2 text-sm text-text-primary">
                      <input type="checkbox" checked={mainMeter} onChange={(e) => setMainMeter(e.target.checked)} />
                      Make it my main meter
                    </label>
                  )}
                </>
              )}
            </>
          )}
        </fieldset>
      )}
      {NEEDS_BILL_REF.includes(type) && (
        <label>
          <span className={labelText}>Biller / account reference</span>
          <input
            type="text"
            value={billingReference}
            onChange={(e) => setBillingReference(e.target.value)}
            className={field}
          />
        </label>
      )}
      {NEEDS_GOV_REF.includes(type) && (
        <label>
          <span className={labelText}>Service reference</span>
          <input
            type="text"
            value={governmentReference}
            onChange={(e) => setGovernmentReference(e.target.value)}
            className={field}
          />
        </label>
      )}

      <label>
        <span className={labelText}>
          {t.amount} ({currency})
        </span>
        <input
          type="text"
          inputMode={currency === "RWF" ? "numeric" : "decimal"}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder="0"
          className={field}
          required
        />
      </label>

      <label>
        <span className={labelText}>{t.noteLabel}</span>
        <input type="text" value={note} onChange={(e) => setNote(e.target.value)} className={field} />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label>
          <span className={labelText}>{t.categoryLabel}</span>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className={field}
          />
        </label>
        {budgets.length > 0 && (
          <label>
            <span className={labelText}>{t.budgetLabel}</span>
            <select value={budgetId} onChange={(e) => setBudgetId(e.target.value)} className={field}>
              <option value="">None</option>
              {budgets.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="rounded-control bg-background px-3 py-2.5 text-xs text-text-secondary">
        {t.handoffNotice}
      </div>

      {error && (
        <p className="text-sm text-attention" role="status">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="min-h-11 rounded-control bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-50"
      >
        {pending ? "Preparing…" : t.prepare}
      </button>
    </form>
  );
}
