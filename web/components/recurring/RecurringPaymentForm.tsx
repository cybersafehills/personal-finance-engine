"use client";

import { useId, useState, useTransition } from "react";
import { createRecurringAction, updateRecurringAction } from "../../app/recurring/actions";
import {
  frequencyOptions,
  parseFrequencyKey,
  type RecurringFormInput,
  reminderOptions,
  scheduleChanged,
  shortDate,
  startingDueDate,
} from "../../lib/recurring/recurring-display";
import { addDays, type Cadence, isIsoDate, scheduleLabel, upcomingDates } from "../../shared/recurrence";

export type FormWallet = { id: string; name: string; currency: string };

const field =
  "min-h-11 w-full rounded-control border border-border-subtle bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent";
const label = "text-xs font-medium text-text-secondary";

function joinDates(dates: string[]): string {
  if (dates.length <= 1) return dates.join("");
  return `${dates.slice(0, -1).join(", ")} and ${dates[dates.length - 1]}`;
}

/**
 * Add or edit a recurring payment. The amount is typed as text and parsed
 * exactly on the server (no number input, so nothing is rounded by the
 * browser). `today` is Kigali's date, from the server.
 */
export function RecurringPaymentForm({
  mode,
  initial,
  wallets,
  today,
  paymentId,
  stored,
  sourceTransactionId,
  notBefore,
  onDone,
  onCancel,
}: {
  mode: "create" | "edit";
  initial: RecurringFormInput;
  wallets: FormWallet[];
  today: string;
  /** Edit only. */
  paymentId?: string;
  /** Edit only: the saved schedule, so unchanged dates are previewed as they are. */
  stored?: { anchorDate: string; cadence: Cadence; intervalCount: number; nextDueDate: string; lastSettledOn: string | null };
  /** "Make this repeat": the transaction it came from. */
  sourceTransactionId?: string | null;
  /** The first day a new one can be due (the day after the transaction). */
  notBefore?: string | null;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const [v, setV] = useState<RecurringFormInput>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ids = {
    name: useId(),
    amount: useId(),
    varies: useId(),
    wallet: useId(),
    currency: useId(),
    freq: useId(),
    anchor: useId(),
    anchorHint: useId(),
    ends: useId(),
    remind: useId(),
    note: useId(),
    error: useId(),
    preview: useId(),
  };
  const set = <K extends keyof RecurringFormInput>(k: K, value: RecurringFormInput[K]) =>
    setV((prev) => ({ ...prev, [k]: value }));

  const wallet = wallets.find((w) => w.id === v.accountId) ?? null;
  const currency = wallet?.currency ?? v.currency;
  const wholeUnits = currency === "RWF";
  const initialFreq = parseFrequencyKey(initial.frequency);
  const freqOptions = frequencyOptions(initialFreq ?? undefined);
  const remindOptions = reminderOptions(initial.reminderDaysBefore);
  // A wallet saved on the payment but since archived still shows, so saving doesn't drop it silently.
  const walletMissing = v.accountId !== "" && !wallet;

  // Live preview: the label and the next three dates, from the same rule the server uses.
  let preview: string | null = null;
  const freq = parseFrequencyKey(v.frequency);
  if (freq && isIsoDate(v.anchorDate)) {
    const s = { anchorDate: v.anchorDate, ...freq };
    // Same rule as the server: an unchanged schedule keeps its date; a changed
    // one starts after the last one marked Paid or skipped.
    const after = stored ? (stored.lastSettledOn ? addDays(stored.lastSettledOn, 1) : null) : notBefore;
    const start = stored && !scheduleChanged(s, stored) ? stored.nextDueDate : startingDueDate(s, today, after);
    const ends = isIsoDate(v.endsOn) ? v.endsOn : null;
    const dates = upcomingDates(s, start, 3).filter((d) => !ends || d <= ends).map((d) => shortDate(d, today));
    preview = dates.length > 0
      ? `${scheduleLabel(s)}. Next: ${joinDates(dates)}.`
      : `${scheduleLabel(s)}. The end date comes before the next one.`;
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-card border border-border-subtle bg-surface p-4"
      aria-label={mode === "create" ? "Add a recurring payment" : `Edit ${initial.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        startTransition(async () => {
          const input = { ...v, currency };
          const res = mode === "create"
            ? await createRecurringAction(input, sourceTransactionId ?? null)
            : await updateRecurringAction(paymentId ?? "", input);
          if (!res.ok) {
            setError(res.error);
            return;
          }
          onDone();
        });
      }}
    >
      <h2 className="text-sm font-semibold text-text-primary">
        {mode === "create" ? "Add a recurring payment" : "Edit recurring payment"}
      </h2>

      <fieldset className="flex flex-col gap-1">
        <legend className={label}>Is it money going out or coming in?</legend>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {([
            ["out", "Money going out"],
            ["in", "Money coming in"],
          ] as const).map(([value, text]) => (
            <label
              key={value}
              className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-control border px-3 py-2.5 text-sm ${
                v.direction === value
                  ? "border-accent bg-background font-semibold text-text-primary"
                  : "border-border-subtle text-text-secondary"
              }`}
            >
              <input
                type="radio"
                name="direction"
                value={value}
                checked={v.direction === value}
                onChange={() => set("direction", value)}
                className="h-4 w-4"
              />
              {text}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.name} className={label}>Name</label>
        <input
          id={ids.name}
          className={field}
          value={v.name}
          maxLength={80}
          required
          autoComplete="off"
          placeholder={v.direction === "in" ? "e.g. Salary" : "e.g. Rent, School fees, CANAL+"}
          onChange={(e) => set("name", e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.wallet} className={label}>Wallet (optional)</label>
          <select
            id={ids.wallet}
            className={field}
            value={v.accountId}
            onChange={(e) => set("accountId", e.target.value)}
          >
            <option value="">No particular wallet</option>
            {walletMissing && <option value={v.accountId}>An archived wallet</option>}
            {wallets.map((w) => <option key={w.id} value={w.id}>{w.name} ({w.currency})</option>)}
          </select>
        </div>
        {!wallet && !walletMissing && (
          <div className="flex flex-col gap-1">
            <label htmlFor={ids.currency} className={label}>Currency</label>
            <select
              id={ids.currency}
              className={field}
              value={v.currency}
              onChange={(e) => set("currency", e.target.value)}
            >
              {["RWF", "USD", "EUR"].map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.amount} className={label}>Amount ({currency})</label>
        <input
          id={ids.amount}
          type="text"
          inputMode={wholeUnits ? "numeric" : "decimal"}
          autoComplete="off"
          required
          value={v.amountText}
          placeholder={wholeUnits ? "50,000" : "50.00"}
          onChange={(e) => set("amountText", e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? ids.error : undefined}
          className={`${field} text-base tabular-nums`}
        />
        <label htmlFor={ids.varies} className="mt-1 flex min-h-11 items-center gap-2 text-sm text-text-secondary">
          <input
            id={ids.varies}
            type="checkbox"
            checked={v.amountVaries}
            onChange={(e) => set("amountVaries", e.target.checked)}
            className="h-4 w-4"
          />
          The amount changes a little each time
        </label>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.freq} className={label}>How often</label>
          <select id={ids.freq} className={field} value={v.frequency} onChange={(e) => set("frequency", e.target.value)}>
            {freqOptions.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.anchor} className={label}>
            {mode === "create" ? "First date" : "Counted from"}
          </label>
          <input
            id={ids.anchor}
            type="date"
            required
            className={field}
            value={v.anchorDate}
            aria-describedby={ids.anchorHint}
            onChange={(e) => set("anchorDate", e.target.value)}
          />
          <p id={ids.anchorHint} className="text-xs text-text-muted">
            Later dates are counted from this one.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.ends} className={label}>Ends (optional)</label>
          <input
            id={ids.ends}
            type="date"
            className={field}
            value={v.endsOn}
            min={isIsoDate(v.anchorDate) ? v.anchorDate : undefined}
            onChange={(e) => set("endsOn", e.target.value)}
          />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={ids.remind} className={label}>Remind me</label>
          <select
            id={ids.remind}
            className={field}
            value={v.reminderDaysBefore === null ? "none" : String(v.reminderDaysBefore)}
            onChange={(e) => set("reminderDaysBefore", e.target.value === "none" ? null : Number(e.target.value))}
          >
            {remindOptions.map((o) => (
              <option key={o.value ?? "none"} value={o.value ?? "none"}>{o.label}</option>
            ))}
          </select>
        </div>
      </div>

      {preview && (
        <p id={ids.preview} aria-live="polite" className="rounded-control bg-background px-3 py-2 text-sm text-text-secondary">
          {preview}
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor={ids.note} className={label}>Note (optional)</label>
        <input
          id={ids.note}
          type="text"
          maxLength={500}
          className={field}
          value={v.note}
          onChange={(e) => set("note", e.target.value)}
        />
      </div>

      {error && <p id={ids.error} role="alert" className="text-sm text-attention">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || v.name.trim() === ""}
          className="min-h-11 rounded-control bg-accent px-4 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-60"
        >
          {pending ? "Saving…" : mode === "create" ? "Save" : "Save changes"}
        </button>
        {onCancel && (
          <button
            type="button"
            disabled={pending}
            onClick={onCancel}
            className="min-h-11 rounded-control px-4 py-2.5 text-sm font-medium text-text-secondary"
          >
            Cancel
          </button>
        )}
      </div>
      <p className="text-xs text-text-muted">
        OneLedger only reminds you. It never pays anything for you.
      </p>
    </form>
  );
}
