"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { confirmPhoneCode, requestPhoneCode, signOutForPhone, updatePhoneNumber } from "../../app/settings/phone-numbers/actions";
import type { SmsLocale } from "../../lib/phone-numbers/words";

type Phone = { id: string; display: string; isPrimary: boolean };
const field = "w-full min-h-11 rounded-control border border-border-strong bg-background px-3 py-2 text-base text-text-primary";
const primaryButton = "min-h-11 rounded-control bg-accent px-4 text-sm font-semibold text-accent-foreground disabled:opacity-50";
const textButton = "min-h-11 rounded-control px-2 text-sm font-medium text-text-secondary underline underline-offset-4 disabled:opacity-50";

const copy = {
  en: { primary: "Primary · used for your transactions", verified: "Verified", makePrimary: "Make primary", remove: "Remove", cancel: "Cancel", removeTitle: "Remove this number?", removePrimary: "If another number remains, it will become your primary number.", choose: "Will you make your transactions from this new number?", yes: "Yes, make it primary", no: "No, keep the current one", number: "Mobile number", help: "We text it a code to check it's yours.", sending: "Sending…", send: "Send code", sent: "Code sent to", pending: "The message may still be on its way to", checking: "Checking…", verify: "Verify", resend: "Send again", change: "Change number", add: "Add another number", failed: "Check your connection and try again.", success: "Number verified.", full: "You can keep up to 3 numbers.", signIn: "Sign out to sign in again", countdown: (n: number) => `Send again in ${n}s` },
  fr: { primary: "Principal · utilisé pour vos transactions", verified: "Vérifié", makePrimary: "Définir comme principal", remove: "Retirer", cancel: "Annuler", removeTitle: "Retirer ce numéro ?", removePrimary: "S'il reste un autre numéro, il deviendra votre numéro principal.", choose: "Effectuerez-vous vos transactions depuis ce nouveau numéro ?", yes: "Oui, en faire le principal", no: "Non, garder le numéro actuel", number: "Numéro de mobile", help: "Nous lui envoyons un code pour vérifier qu'il vous appartient.", sending: "Envoi…", send: "Envoyer le code", sent: "Code envoyé au", pending: "Le message est peut-être encore en cours d'envoi au", checking: "Vérification…", verify: "Vérifier", resend: "Renvoyer le code", change: "Changer de numéro", add: "Ajouter un autre numéro", failed: "Vérifiez votre connexion et réessayez.", success: "Numéro vérifié.", full: "Vous pouvez garder jusqu'à 3 numéros.", signIn: "Se déconnecter pour se reconnecter", countdown: (n: number) => `Renvoyer dans ${n} s` },
};

export function PhoneNumbersManager({ phones, locale = "en" }: { phones: Phone[]; locale?: SmsLocale }) {
  const t = copy[locale];
  const router = useRouter();
  const [adding, setAdding] = useState(phones.length === 0);
  const [phone, setPhone] = useState("");
  const [challenge, setChallenge] = useState<{ id: string; display: string; pending: boolean } | null>(null);
  const [code, setCode] = useState("");
  const [askPrimary, setAskPrimary] = useState<string | null>(null);
  const [remove, setRemove] = useState<Phone | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reauth, setReauth] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now);
  const [pending, start] = useTransition();
  const operation = useRef<string | undefined>(undefined);
  const numberInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (challenge) codeInput.current?.focus(); else if (adding) numberInput.current?.focus(); }, [challenge, adding]);
  const remaining = Math.max(0, Math.ceil((deadline - now) / 1000));

  function run(work: () => Promise<void>) {
    setError(null); setNotice(null); setReauth(false);
    start(async () => { try { await work(); } catch { setError(t.failed); } });
  }
  const wait = (seconds: number) => { setNow(Date.now()); setDeadline(Date.now() + seconds * 1000); };
  const send = () => run(async () => {
    operation.current ??= crypto.randomUUID();
    const res = await requestPhoneCode(phone, operation.current, locale, !!challenge);
    if (!res.ok) {
      setError(res.error); setReauth(res.status === "reauth");
      if ("retryAfter" in res && res.retryAfter) wait(res.retryAfter);
      if (res.status !== "wait") operation.current = undefined;
      if (res.status === "already_verified") { setAdding(false); setChallenge(null); router.refresh(); }
      return;
    }
    operation.current = undefined;
    setChallenge({ id: res.challengeId, display: res.display, pending: res.pending });
    setCode(""); wait(res.retryAfter);
  });
  const confirm = () => run(async () => {
    if (!challenge) return;
    const res = await confirmPhoneCode(challenge.id, code, locale);
    if (!res.ok) { setError(res.error); setReauth(res.status === "reauth"); codeInput.current?.focus(); return; }
    setChallenge(null); setAdding(false); setPhone(""); setCode("");
    setNotice(t.success); setAskPrimary(res.isPrimary ? null : res.phoneId); router.refresh();
  });
  const change = (action: "primary" | "remove", id: string) => run(async () => {
    const res = await updatePhoneNumber(action, id, locale);
    if (!res.ok) { setError(res.error); setReauth(res.status === "reauth"); return; }
    setAskPrimary(null); setRemove(null); router.refresh();
  });
  return (
    <div lang={locale} className="flex flex-col gap-4">
      {phones.length > 0 && <ul className="flex flex-col gap-2">{phones.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-border-subtle bg-surface p-4">
          <span><span className="block text-sm font-medium tabular-nums text-text-primary">{p.display}</span><span className="text-xs text-text-muted">{p.isPrimary ? t.primary : t.verified}</span></span>
          <span className="flex gap-2">{!p.isPrimary && <button type="button" disabled={pending} className={textButton} onClick={() => change("primary", p.id)}>{t.makePrimary}</button>}
            <button type="button" disabled={pending} className={textButton} aria-label={`${t.remove} ${p.display}`} onClick={() => setRemove(p)}>{t.remove}</button></span>
        </li>))}</ul>}
      {remove && <div className="rounded-card border border-border-subtle p-4" role="group" aria-label={t.removeTitle}><p>{t.removeTitle} {remove.display}</p>{remove.isPrimary && <p>{t.removePrimary}</p>}<button type="button" disabled={pending} className={primaryButton} onClick={() => change("remove", remove.id)}>{t.remove}</button><button type="button" className={textButton} onClick={() => setRemove(null)}>{t.cancel}</button></div>}
      {askPrimary && <div className="rounded-card border border-border-subtle p-4" role="group" aria-label={t.choose}><p>{t.choose}</p><button type="button" className={primaryButton} disabled={pending} onClick={() => change("primary", askPrimary)}>{t.yes}</button><button type="button" className={textButton} onClick={() => setAskPrimary(null)}>{t.no}</button></div>}
      {adding && !challenge && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label className="flex flex-col gap-1 text-sm"><span>{t.number}</span><input ref={numberInput} type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => { setPhone(e.target.value); operation.current = undefined; }} placeholder="078 812 3456" className={field} disabled={pending} required /><span className="text-xs text-text-muted">{t.help}</span></label>
        <button type="submit" disabled={pending || remaining > 0} className={primaryButton}>{pending ? t.sending : remaining ? t.countdown(remaining) : t.send}</button>
      </form>}
      {challenge && <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); confirm(); }}>
        <label className="flex flex-col gap-1 text-sm"><span>{challenge.pending ? t.pending : t.sent} {challenge.display}</span><input ref={codeInput} type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={field} disabled={pending} required /></label>
        <button type="submit" disabled={pending || code.length !== 6} className={primaryButton}>{pending ? t.checking : t.verify}</button>
        <div className="flex gap-2"><button type="button" disabled={pending || remaining > 0} className={textButton} onClick={send}>{remaining ? t.countdown(remaining) : t.resend}</button><button type="button" disabled={pending} className={textButton} onClick={() => { setChallenge(null); setCode(""); setError(null); operation.current = undefined; }}>{t.change}</button></div>
      </form>}
      {!adding && !challenge && phones.length < 3 && <button type="button" className={`${textButton} self-start`} onClick={() => setAdding(true)}>{t.add}</button>}
      {phones.length >= 3 && <p>{t.full}</p>}
      {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="text-sm text-attention">{error}</p>}
      {reauth && <form action={signOutForPhone}><button type="submit" className={textButton}>{t.signIn}</button></form>}
    </div>
  );
}
