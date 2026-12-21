"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { buttonCls, ghostButtonCls, inputCls } from "../../../../../components/ui/primitives";
import { createLink, sendLink, type LinkState, type SendState } from "./actions";

type Props = { kinds: { value: string; label: string }[]; days: number[]; from?: { id: string; company: string; kind: string; email: string; contact: string } };

function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState("");
  return <button type="button" className={ghostButtonCls} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setState("Copied"); } catch { setState("Select and copy it"); }
    setTimeout(() => setState(""), 2500);
  }}><span aria-live="polite">{state || label}</span></button>;
}

function MadeLink({ made, fromEnquiry }: { made: NonNullable<LinkState["made"]>; fromEnquiry: boolean }) {
  const [sent, action] = useActionState<SendState, FormData>(sendLink, made.send ?? {});
  return (
    <div className="rounded-control border border-border bg-surface-muted p-3">
      <p role="status" className="text-sm font-medium">{sent.sentTo ? `Link for ${made.advertiser} emailed to ${sent.sentTo}.` : `Link for ${made.advertiser} is ready.`}</p>
      {sent.error ? <p role="alert" className="mt-1 text-sm text-danger-ink">{sent.error}</p> : null}
      <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" name="token" value={made.token} />
        {fromEnquiry ? <><input type="hidden" name="email" value={made.email} />{sent.sentTo ? null : <p className="w-full text-sm text-text-2">Send it to <span className="font-medium text-text">{made.email}</span>, the address they gave in their enquiry.</p>}</>
          : <label className="min-w-56 flex-1 text-sm"><span className="mb-1 block text-text-2">{sent.sentTo ? "Send it again, or to someone else" : "Email it to"}</span>
            <input key={sent.sentTo ?? ""} name="email" type="email" required maxLength={254} defaultValue={sent.sentTo ?? made.email} className={`${inputCls} w-full`} /></label>}
        <SubmitButton className={sent.sentTo ? ghostButtonCls : buttonCls}>{sent.sentTo ? "Send again" : "Send email"}</SubmitButton>
      </form>
      <label className="mt-3 block text-sm"><span className="mb-1 block text-text-2">Or send it yourself. Copy it now: it is shown only once.</span>
        <input readOnly value={made.url} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} w-full font-mono text-xs`} /></label>
      <div className="mt-2 flex flex-wrap gap-2"><Copy text={made.url} label="Copy link" /><Copy text={made.message} label="Copy message" /></div>
    </div>
  );
}

export function LinkForm({ kinds, days, from }: Props) {
  const [state, action] = useActionState<LinkState, FormData>(createLink, {});
  const field = `${inputCls} w-full`;
  return (
    <div className="space-y-4">
      {/* React resets a form after its action; keep what was typed and chosen instead. */}
      <form action={action} onReset={(e) => e.preventDefault()} className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {from ? <><input type="hidden" name="enquiry_id" value={from.id} /><input type="hidden" name="contact" value={from.contact} /></> : null}
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Advertiser</span><input name="advertiser" defaultValue={from?.company} className={field} required minLength={2} maxLength={120} /></label>
        <label className="text-sm"><span className="mb-1 block text-text-2">Advertiser type</span><select name="kind" defaultValue={from?.kind} className={field}>{kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
        <label className="text-sm"><span className="mb-1 block text-text-2">Works for</span><select name="days" defaultValue={30} className={field}>{days.map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
        {from ? <p className="text-sm text-text-2 md:col-span-4"><input type="hidden" name="email" value={from.email} />The email goes to <span className="break-all font-medium text-text">{from.email}</span>, the address they gave in their enquiry.</p>
          : <><label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Their email address</span><input name="email" type="email" maxLength={254} placeholder="name@company.com" className={field} /></label>
            <p className="self-end text-xs text-text-3 md:col-span-2">We send our standard email with a button to their page and its last day. Replies come to the OneLedger contact mailbox.</p></>}
        <div className="flex flex-wrap items-center gap-3 md:col-span-4">
          <SubmitButton name="deliver" value="email" className={buttonCls}>Create and email link</SubmitButton>
          <SubmitButton name="deliver" value="copy" className={ghostButtonCls}>Create link only</SubmitButton>
          <span className="text-xs text-text-3">Banks and lenders must be a financial provider: their ads need a disclosure and a Platform Owner&apos;s approval.</span></div>
      </form>
      {state.error ? <p role="alert" className="text-sm text-danger-ink">{state.error}</p> : null}
      {state.made ? <MadeLink key={state.made.token} made={state.made} fromEnquiry={Boolean(from)} /> : null}
    </div>
  );
}
