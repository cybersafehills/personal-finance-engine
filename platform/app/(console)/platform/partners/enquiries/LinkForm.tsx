"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { buttonCls, ghostButtonCls, inputCls } from "../../../../../components/ui/primitives";
import { createLink, type LinkState } from "./actions";

type Props = { kinds: { value: string; label: string }[]; days: number[]; from?: { id: string; company: string; kind: string; email: string; contact: string } };

function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState("");
  return <button type="button" className={ghostButtonCls} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setState("Copied"); } catch { setState("Select and copy it"); }
    setTimeout(() => setState(""), 2500);
  }}><span aria-live="polite">{state || label}</span></button>;
}

export function LinkForm({ kinds, days, from }: Props) {
  const [state, action] = useActionState<LinkState, FormData>(createLink, {});
  return (
    <div className="space-y-4">
      <form action={action} className="grid grid-cols-1 gap-3 md:grid-cols-4">
        {from ? <><input type="hidden" name="enquiry_id" value={from.id} /><input type="hidden" name="email" value={from.email} /><input type="hidden" name="contact" value={from.contact} /></> : null}
        <label className="text-sm md:col-span-2"><span className="mb-1 block text-text-2">Advertiser</span><input name="advertiser" required minLength={2} maxLength={120} defaultValue={from?.company} className={`${inputCls} w-full`} /></label>
        <label className="text-sm"><span className="mb-1 block text-text-2">Advertiser type</span><select name="kind" defaultValue={from?.kind} className={`${inputCls} w-full`}>{kinds.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}</select></label>
        <label className="text-sm"><span className="mb-1 block text-text-2">Works for</span><select name="days" defaultValue={30} className={`${inputCls} w-full`}>{days.map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
        <div className="flex flex-wrap items-center gap-3 md:col-span-4"><SubmitButton className={buttonCls}>Create link</SubmitButton>
          <span className="text-xs text-text-3">Banks and lenders must be a financial provider: their ads need a disclosure and a Platform Owner&apos;s approval.</span></div>
      </form>
      {state.error ? <p role="alert" className="text-sm text-danger-ink">{state.error}</p> : null}
      {state.made ? (
        <div role="status" className="rounded-control border border-border bg-surface-muted p-3">
          <p className="text-sm font-medium">Link for {state.made.advertiser}. Copy it now: it is shown only once.</p>
          <input readOnly aria-label="Private link" value={state.made.url} onFocus={(e) => e.currentTarget.select()} className={`${inputCls} mt-2 w-full font-mono text-xs`} />
          <div className="mt-2 flex flex-wrap gap-2"><Copy text={state.made.url} label="Copy link" /><Copy text={state.made.message} label="Copy message" /><a href={state.made.mailto} className={ghostButtonCls}>Open in email</a></div>
        </div>
      ) : null}
    </div>
  );
}
