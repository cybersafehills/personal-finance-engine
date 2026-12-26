"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createTrustedRecipient, prepareDraftForDial, recordHandoff } from "../../app/pay/assisted-actions";
import { getSplitOfferAction, startSplitAction } from "../../app/pay/splits/actions";
import { SaveOnBanner, SaveOnSheet } from "./SaveOnSheet";
import { EkashHandoff, type EkashPanel } from "./EkashHandoff";
import { PageHeader } from "../PageHeader";
import type { SplitOffer } from "../../lib/pay/splits/offer";
import { fill, formatRwf } from "../../lib/pay/splits/format";
import { messages } from "../../lib/ussd/messages";
import { providerNetworkForAccount } from "../../lib/pay/phone";
import { buildTelHref, detectDialerCapability } from "../../lib/ussd/capability";
import { mayDialNow } from "../../lib/pay/dial-gate";
import { createKeyTracker } from "../../lib/pay/key";
import { buildEkashCode } from "../../lib/pay/ekash";
import {
  missingDigitsNote,
  readReceiver,
  type Receiver,
  type ReceiverChoice,
  receiverLabel,
  receiverProblem,
} from "../../lib/pay/receiver";
import { matchingSaved, type Payee } from "../../lib/pay/payees";
import { readTypedAmount } from "../../lib/typed-amount";

// Paying a person, a bank account or a merchant from one receiver box, as in the
// mobile app. What the box holds decides the route:
//  - a number on the paying SIM's own network, or a merchant code: a saved
//    draft, reviewed on the next page before it is dialled;
//  - another network or a bank account: eKash. There is NO draft on this route
//    (the server would pick the receiver's own network's send code), so the
//    code is shown here to be checked and dialled.

const t = messages().pay.assisted;
const ts = messages().pay.splits;

const MAX_RWF = 999_999_999;

const field =
  "w-full rounded-control border border-border-subtle bg-surface px-3 py-2.5 text-sm text-text-primary outline-none focus:border-accent";
const labelText = "mb-1 block text-sm font-medium text-text-secondary";
const choiceButton =
  "min-h-11 rounded-full border border-border-subtle px-3 text-sm font-medium text-accent hover:bg-background";
const primaryButton =
  "min-h-11 rounded-control bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground disabled:opacity-50";

type Account = { id: string; name: string; provider: string; currency: string };
type Budget = { id: string; name: string };

export type ReceiverDefaults = {
  accountId?: string;
  budgetId?: string;
  text?: string;
  choice?: ReceiverChoice;
  name?: string;
  /** Whole RWF to start with ("Pay now" on a recurring payment); still editable. */
  amount?: string;
};

/** Whole francs only: "5,000" and "5 000" are fine, "5000.5" is not. */
function parseRwf(text: string): number | null {
  const read = readTypedAmount(text, "RWF");
  return read.ok && read.minor > 0n && read.minor <= BigInt(MAX_RWF) ? Number(read.minor) : null;
}

const isEkash = (
  r: Receiver,
): r is Extract<Receiver, { kind: "ekash_wallet" | "ekash_account" }> =>
  r.kind === "ekash_wallet" || r.kind === "ekash_account";

export function ReceiverPaymentForm({
  startAs,
  accounts,
  budgets,
  savedPayees,
  recentPayees,
  defaults,
  fromLink,
  canSavePayee,
  splitsEnabled,
  ekash,
  ekashLimit,
  airtelMenu: airtelMenuCode,
  quickAmounts,
}: {
  /** The route's own kind: only names the page until the receiver says otherwise. */
  startAs: "pay_person" | "pay_merchant";
  /** RWF mobile-money accounts. */
  accounts: Account[];
  budgets: Budget[];
  savedPayees: Payee[];
  recentPayees: Payee[];
  defaults: ReceiverDefaults;
  /** The receiver or name came in the page's address, not from the person. */
  fromLink: boolean;
  canSavePayee: boolean;
  splitsEnabled: boolean;
  /** The published eKash code; null when there isn't one. */
  ekash: { template: string; caution: string | null } | null;
  /** The most eKash sends at a time, whole RWF; null when it couldn't be read. */
  ekashLimit: number | null;
  /** The published Airtel Money menu code. */
  airtelMenu: string | null;
  /** The published suggested amounts, whole RWF. */
  quickAmounts: number[];
}) {
  const router = useRouter();
  // One request id per payment asked for: it changes with the receiver, account or amount.
  const [keys] = useState(() => createKeyTracker());
  // A phone can open the dialer from the same tap that prepares the payment.
  const [canDial, setCanDial] = useState(false);
  const [, detect] = useTransition();
  useEffect(() => {
    detect(() => setCanDial(detectDialerCapability(navigator.userAgent).canAttemptDialer));
  }, []);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [passedFor, setPassedFor] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [accountId, setAccountId] = useState(
    accounts.find((a) => a.id === defaults.accountId)?.id ?? accounts[0]?.id ?? "",
  );
  const [text, setText] = useState(defaults.text ?? "");
  // What the text is, when something already knows; it lapses once the text changes.
  const [chosen, setChosen] = useState<{ text: string; choice: ReceiverChoice } | null>(
    defaults.text && defaults.choice ? { text: defaults.text, choice: defaults.choice } : null,
  );
  const [letters, setLetters] = useState(false);
  const [name, setName] = useState(defaults.name ?? "");
  const [amount, setAmount] = useState(() => (defaults.amount && /^[1-9]\d{0,11}$/.test(defaults.amount) ? defaults.amount : ""));
  const [note, setNote] = useState("");
  const [category, setCategory] = useState("");
  const [budgetId, setBudgetId] = useState(defaults.budgetId ?? "");
  const [save, setSave] = useState(false);
  const [saveResult, setSaveResult] = useState<string | null>(null);
  // The phone-like merchant code and amount already checked once.
  const [checkedShort, setCheckedShort] = useState<string | null>(null);
  // The eKash code on show, and the receiver and account it was built for.
  const [shown, setShown] = useState<(EkashPanel & { for: string; handedOff: boolean }) | null>(
    null,
  );
  const [overEkashChoice, setOverEkashChoice] = useState(false);
  const [offerFor, setOfferFor] = useState<{ key: string; offer: SplitOffer | null } | null>(null);
  const [splitPending, setSplitPending] = useState(false);

  const account = accounts.find((a) => a.id === accountId);
  const payer = providerNetworkForAccount(account?.provider);
  const choice = chosen?.text === text ? chosen.choice : null;
  const receiver = readReceiver(text, payer, choice);
  const overEkash = isEkash(receiver);
  const airtelMenu = isEkash(receiver) && receiver.via === "airtel";
  const kind = receiver.kind === "merchant" || receiver.kind === "needs_mtn" ||
      (receiver.kind === "empty" && startAs === "pay_merchant")
    ? "pay_merchant"
    : "pay_person";
  const amountRwf = parseRwf(amount);
  const limitText = ekashLimit === null ? null : formatRwf(String(ekashLimit));
  const overLimit = overEkash && ekashLimit !== null && (amountRwf ?? 0) > ekashLimit;
  const ekashReceiver = receiver.kind === "ekash_wallet"
    ? receiver.local
    : receiver.kind === "ekash_account"
    ? receiver.account
    : null;
  const saved = matchingSaved(savedPayees, receiver);
  const usable = receiver.kind === "momo" || receiver.kind === "merchant" || overEkash;
  const offerSave = canSavePayee && usable && !saved;

  // A shown code stands only for exactly what it was built from. Once it has
  // been dialled or copied the amount is cleared, and it stays on show while
  // the receiver is unchanged.
  const shownKey = (rwf: number) => `${accountId}|${ekashReceiver}|${rwf}`;
  const panel = shown && ekashReceiver &&
      (shown.handedOff
        ? amount === "" && shown.for.startsWith(`${accountId}|${ekashReceiver}|`)
        : amountRwf !== null && shown.for === shownKey(amountRwf))
    ? shown
    : null;

  // Splits apply to drafts only. The server decides; nothing is computed here.
  const splitCapable = splitsEnabled &&
    (receiver.kind === "momo" || receiver.kind === "merchant");
  const draftNumber = receiver.kind === "momo" ? receiver.msisdn : undefined;
  const offerKey = splitCapable && amountRwf !== null
    ? JSON.stringify([kind, overEkashChoice, accountId, draftNumber ?? text, amountRwf])
    : null;
  const offer = offerKey !== null && offerFor?.key === offerKey ? offerFor.offer : null;

  useEffect(() => {
    if (offerKey === null || amountRwf === null) return;
    let cancelled = false;
    const handle = setTimeout(async () => {
      const res = await getSplitOfferAction({
        paymentType: kind,
        networkSlug: overEkashChoice ? "ekash" : null,
        sourceAccountId: accountId || undefined,
        recipientMsisdn: draftNumber,
        amountMinor: amountRwf,
      });
      if (!cancelled) setOfferFor({ key: offerKey, offer: res.ok ? res.offer : null });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offerKey]);

  function changeText(next: string) {
    setText(next);
    setError(null);
    setSaveResult(null);
  }

  function pick(p: Payee) {
    setText(p.text);
    setChosen({ text: p.text, choice: p.choice });
    setName(p.name === p.text ? "" : p.name);
    setSave(false);
    setError(null);
    setSaveResult(null);
  }

  function readAs(next: ReceiverChoice) {
    setChosen({ text, choice: next });
    setError(null);
  }

  /** Best effort: a payee that can't be saved never blocks a payment. */
  async function savePayee(): Promise<boolean> {
    const res = await createTrustedRecipient({
      displayName: name,
      ...(receiver.kind === "momo" || receiver.kind === "ekash_wallet"
        ? { kind: "phone", msisdn: receiver.msisdn }
        : receiver.kind === "merchant"
        ? { kind: "merchant", merchantCode: receiver.code }
        : { kind: "other", accountReference: ekashReceiver ?? "" }),
    }).catch(() => ({ ok: false as const, error: "" }));
    setSaveResult(
      res.ok ? "Payee saved." : res.error || "The payee couldn't be saved.",
    );
    return res.ok;
  }

  /** Amount and name checks shared by every route; null once an error is shown. */
  function checkedAmount(): number | null {
    if (amountRwf === null) {
      setError("Enter an amount greater than zero, in whole RWF.");
      return null;
    }
    if (offerSave && save && !name.trim()) {
      setError("Add a name to save this payee, or turn saving off.");
      return null;
    }
    return amountRwf;
  }

  function showEkash() {
    if (!isEkash(receiver) || !ekashReceiver) return;
    if (overLimit) {
      setError(`eKash sends up to ${limitText} RWF at a time. Enter a smaller amount.`);
      return;
    }
    const rwf = checkedAmount();
    if (rwf === null) return;
    let next: EkashPanel;
    if (receiver.via === "airtel") {
      if (!airtelMenuCode) {
        setError("The Airtel Money code isn't available right now. Open your provider's menu yourself.");
        return;
      }
      next = {
        display: airtelMenuCode,
        telHref: buildTelHref(airtelMenuCode),
        steps: `In the Airtel Money menu, choose the bank or eKash option, then enter ${ekashReceiver} and ${formatRwf(String(rwf))} RWF.`,
      };
    } else {
      if (!ekash) {
        setError("The eKash code isn't available right now. Use your provider's menu.");
        return;
      }
      const code = buildEkashCode(ekash.template, ekashReceiver, String(rwf));
      if (!code.ok) {
        setError(code.error);
        return;
      }
      next = code;
    }
    setShown({ ...next, for: shownKey(rwf), handedOff: false });
    if (offerSave && save) {
      void savePayee().then((ok) => {
        if (!ok) return;
        setSave(false);
        router.refresh();
      });
    }
  }

  function handedOff() {
    setShown((s) => (s ? { ...s, handedOff: true } : s));
    // Sending again takes entering the amount again.
    setAmount("");
  }

  function buildDraft(amountMinor: number) {
    return {
      paymentType: kind,
      sourceAccountId: accountId || undefined,
      // The paying SIM's network decides the code. A merchant has no number for
      // the server to guess it from.
      provider: payer ?? undefined,
      amountMinor,
      recipientName: name.trim() || undefined,
      recipientMsisdn: draftNumber,
      merchantCode: receiver.kind === "merchant" ? receiver.code : undefined,
      note: note.trim() || undefined,
      category: category.trim() || undefined,
      budgetId: budgetId || undefined,
      trustedRecipientId: saved?.savedId,
      idempotencyKey: keys.keyFor(
        [kind, draftNumber ?? (receiver.kind === "merchant" ? receiver.code : text), accountId, amountMinor].join("|"),
      ),
    };
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    setError(null);

    const problem = receiverProblem(receiver);
    if (problem) {
      setError(problem);
      return;
    }
    if (overEkash) {
      showEkash();
      return;
    }
    // Only these two routes may ever become a draft.
    if (receiver.kind !== "momo" && receiver.kind !== "merchant") return;
    const rwf = checkedAmount();
    if (rwf === null) return;
    // Starts like a phone number but is short: paid as a merchant code only on a second try.
    if (receiver.kind === "merchant" && receiver.missing && checkedShort !== `${receiver.code}|${rwf}`) {
      setCheckedShort(`${receiver.code}|${rwf}`);
      setError(`Check the receiver. Press again to pay merchant code ${receiver.code}.`);
      return;
    }

    // A Save On suggestion is shown before anything is prepared. If its answer
    // hasn't arrived yet, ask now; a failed check never blocks the payment.
    if (splitCapable && offerKey !== null) {
      if (offer && passedFor !== offerKey) {
        setSheetOpen(true);
        return;
      }
      if (!offer && offerFor?.key !== offerKey) {
        setPending(true);
        const asked = await getSplitOfferAction({
          paymentType: kind,
          networkSlug: overEkashChoice ? "ekash" : null,
          sourceAccountId: accountId || undefined,
          recipientMsisdn: draftNumber,
          amountMinor: rwf,
        }).catch(() => null);
        setPending(false);
        if (asked?.ok && asked.offer) {
          setOfferFor({ key: offerKey, offer: asked.offer });
          setSheetOpen(true);
          return;
        }
      }
    }
    await prepare(rwf);
  }

  /** Prepares the draft. On a phone, that same tap also opens the dialer, but never twice. */
  async function prepare(rwf: number) {
    setPending(true);
    const res = await prepareDraftForDial(buildDraft(rwf), canDial && !fromLink);
    if (!res.ok) {
      setPending(false);
      setError(res.error);
      return;
    }
    // Straight after the server answers, while the tap still counts for the browser.
    const dialNow = mayDialNow({
      canDial,
      fromLink,
      existed: res.existed,
      codeOk: res.telHref !== null,
      sessionFresh: res.sessionFresh,
      offerPending: false,
      startedSplit: false,
    });
    let dialedUnrecorded = false;
    if (dialNow && res.telHref) {
      window.location.assign(res.telHref);
      const recorded = await recordHandoff(res.id, "dialer", "dialer_opened").catch(() => null);
      dialedUnrecorded = !recorded?.ok;
    }
    const payeeFailed = offerSave && save && !(await savePayee());
    const flags = new URLSearchParams();
    if (payeeFailed) flags.set("payee", "failed");
    if (dialedUnrecorded) flags.set("dialed", "1");
    router.push(`/pay/${res.id}${flags.size ? `?${flags}` : ""}`);
    router.refresh();
  }

  /** "Send as one transfer instead": only for fee-saving suggestions, never above a network's limit. */
  async function sendAsOne() {
    if (offerKey === null || pending) return;
    setPassedFor(offerKey);
    setSheetOpen(false);
    const rwf = checkedAmount();
    if (rwf !== null) await prepare(rwf);
  }

  // The server recomputes the parts from the amount, so what is stored is never
  // what the browser displayed.
  async function onStartSplit() {
    if (splitPending || pending || !splitCapable) return;
    setError(null);
    const rwf = checkedAmount();
    if (rwf === null) return;
    setSplitPending(true);
    const res = await startSplitAction({
      ...buildDraft(rwf),
      networkSlug: overEkashChoice ? "ekash" : null,
    });
    if (!res.ok) {
      setSplitPending(false);
      setError(res.error);
      return;
    }
    setSheetOpen(false);
    const payeeFailed = offerSave && save && !(await savePayee());
    router.push(`/pay/${res.intentId}${payeeFailed ? "?payee=failed" : ""}`);
    router.refresh();
  }

  const label = receiverLabel(receiver);
  const missing = missingDigitsNote(receiver);
  const otherReading = receiver.kind === "merchant" || receiver.kind === "ekash_account"
    ? receiver.canBe[0]
    : undefined;
  const standingProblem = receiver.kind === "needs_mtn" ||
      (receiver.kind === "invalid" && text.trim().length >= 8)
    ? receiverProblem(receiver)
    : null;
  // This tap is the review, so the amount is on the button.
  const withAmount = (text: string) => amountRwf !== null ? `${text} · ${formatRwf(String(amountRwf))} RWF` : text;
  const submitLabel = !overEkash
    ? withAmount(canDial && !fromLink ? "Prepare and dial" : t.prepare)
    : airtelMenu
    ? "Show Airtel steps"
    : "Show eKash code";

  return (
    <div>
      <PageHeader
        title={t.newTitle[kind]}
        subtitle={t.feeNotice}
        backHref="/"
        backLabel="Home"
      />
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {recentPayees.length > 0 && (
          <div role="group" aria-label="Paid before" className="flex gap-2 overflow-x-auto pb-1">
            {recentPayees.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => pick(p)}
                aria-pressed={text === p.text}
                className="min-h-11 shrink-0 rounded-full border border-border-subtle bg-surface px-3 text-sm text-text-secondary aria-pressed:border-accent aria-pressed:text-accent"
              >
                {p.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <label>
            <span className={labelText}>Receiver</span>
            <input
              type="text"
              inputMode={letters ? "text" : "tel"}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={80}
              value={text}
              onChange={(e) => changeText(e.target.value)}
              placeholder="Number, account or code"
              className={field}
              aria-describedby="receiver-reading"
            />
          </label>
          <div id="receiver-reading" aria-live="polite" className="flex flex-col gap-1 empty:hidden">
            {label && <p className="text-xs font-medium text-text-secondary">{label}</p>}
            {missing && <p className="text-xs text-attention">{missing}</p>}
            {standingProblem && <p className="text-sm text-attention">{standingProblem}</p>}
            {airtelMenu && (
              <p className="text-xs text-text-muted">
                Airtel&apos;s eKash opens in its menu: no ready-made code is verified yet.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {otherReading && (
              <button type="button" className={choiceButton} onClick={() => readAs(otherReading)}>
                {otherReading === "account" ? "It's a bank account" : "It's a merchant code"}
              </button>
            )}
            {savedPayees.length > 0 && (
              <select
                aria-label="Saved payees"
                value={saved?.key ?? ""}
                onChange={(e) => {
                  const found = savedPayees.find((p) => p.key === e.target.value);
                  if (found) pick(found);
                }}
                className="min-h-11 max-w-full rounded-control border border-border-subtle bg-surface px-3 text-sm text-text-primary"
              >
                <option value="">Saved payees…</option>
                {savedPayees.map((p) => (
                  <option key={p.key} value={p.key}>{p.name}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              aria-pressed={letters}
              onClick={() => setLetters((v) => !v)}
              className="min-h-11 px-2 text-sm text-text-muted underline"
            >
              {letters ? "Use number keypad" : "Account has letters"}
            </button>
          </div>
          {receiver.kind === "ambiguous" && (
            <div role="group" aria-label="What is this?" className="flex flex-col gap-2">
              <p className="text-sm text-text-secondary">Is this a phone number or a bank account?</p>
              <div className="flex flex-wrap gap-2">
                {receiver.msisdn && (
                  <button type="button" className={choiceButton} onClick={() => readAs("phone")}>
                    Phone number
                  </button>
                )}
                <button type="button" className={choiceButton} onClick={() => readAs("account")}>
                  Bank account
                </button>
              </div>
            </div>
          )}
        </div>

        <label>
          <span className={labelText}>Name (optional)</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={field}
          />
        </label>
        {offerSave && (
          <label className="flex min-h-11 items-center gap-2 text-sm text-text-secondary">
            <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
            Save this payee
          </label>
        )}
        {saveResult && (
          <p className="text-sm text-text-secondary" role="status">{saveResult}</p>
        )}

        {accounts.length > 0
          ? (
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
          )
          : (
            <p className="text-sm text-text-muted">
              No RWF mobile-money account yet, so this is prepared as an MTN MoMo payment.
            </p>
          )}

        <label>
          <span className={labelText}>{t.amount} (RWF)</span>
          <input
            type="text"
            inputMode="numeric"
            value={amount}
            onChange={(e) => {
              setAmount(e.target.value);
              setError(null);
            }}
            placeholder="0"
            className={field}
          />
        </label>
        <div role="group" aria-label="Quick amounts" className="-mt-2 flex flex-wrap gap-2 empty:hidden">
          {quickAmounts.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => {
                setAmount(String(value));
                setError(null);
              }}
              className="min-h-11 rounded-full border border-border-subtle bg-surface px-3 text-sm tabular-nums text-text-secondary hover:bg-background"
            >
              {value.toLocaleString("en-US")}
            </button>
          ))}
        </div>
        {overLimit && (
          <p className="text-sm text-attention" role="alert">
            eKash sends up to {limitText} RWF at a time. Enter a smaller amount.
          </p>
        )}

        {splitCapable && (
          <label className="flex items-start gap-2 text-sm text-text-secondary">
            <input
              type="checkbox"
              checked={overEkashChoice}
              onChange={(e) => setOverEkashChoice(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium text-text-primary">{ts.ekashChoice}</span>
              {limitText && (
                <span className="block text-xs">{fill(ts.ekashHint, { capacity: limitText })}</span>
              )}
            </span>
          </label>
        )}

        {overEkash
          ? (
            <p className="rounded-control bg-background px-3 py-2.5 text-xs text-text-secondary">
              This goes over eKash. OneLedger keeps no draft for it, so there is no note, category
              or budget to set here.
            </p>
          )
          : (
            <>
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
                        <option key={b.id} value={b.id}>{b.name}</option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </>
          )}

        {splitCapable && offer && <SaveOnBanner offer={offer} onOpen={() => setSheetOpen(true)} />}
        {splitsEnabled && (
          <p className="text-xs text-text-muted">
            <Link href="/pay/splits" className="underline">{ts.settings.title}</Link>
          </p>
        )}

        <div className="rounded-control bg-background px-3 py-2.5 text-xs text-text-secondary">
          {t.handoffNotice}
        </div>
        {fromLink && (
          <p className="text-xs text-text-muted">
            Filled in from a link. Check who you are paying before you dial.
          </p>
        )}

        {error && (
          <p className="text-sm text-attention" role="alert">{error}</p>
        )}

        {panel
          ? (
            <EkashHandoff
              key={panel.display}
              panel={panel}
              caution={airtelMenu ? null : ekash?.caution ?? null}
              handedOff={panel.handedOff}
              onHandedOff={handedOff}
            />
          )
          : (
            <button type="submit" disabled={pending || receiver.kind === "needs_mtn"} className={primaryButton}>
              {pending ? "Preparing…" : submitLabel}
            </button>
          )}
      </form>
      {sheetOpen && splitCapable && offer && (
        <SaveOnSheet
          offer={offer}
          busy={splitPending}
          problem={error}
          onAccept={onStartSplit}
          onSendOne={offer.kind === "fee_saving" ? sendAsOne : undefined}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </div>
  );
}
