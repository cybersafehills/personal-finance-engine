"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { Card, ErrorState, buttonCls, ghostButtonCls } from "../../../../components/ui/primitives";
import { feeText, serviceProblem, tidyNumber, type Group, type Values } from "../../../../lib/console/app-content";
import { saveService } from "./actions";
import { Field, area, field } from "./Field";

/** Adds or changes one service, with what people will see beside it. */
export function ServiceForm({ id, version, initial, groups, live, canPublish }: { id?: string; version?: number; initial: Values; groups: Group[]; live: boolean; canPublish: boolean }) {
  const [v, setV] = useState(initial);
  const [checked, setChecked] = useState(false);
  const [state, action] = useActionState(saveService, { error: null });
  const set = (k: keyof Values) => (e: { target: { value: string } }) => setV((old) => ({ ...old, [k]: e.target.value }));
  const problem = serviceProblem(v), fee = tidyNumber(v.fee);
  return <form action={action} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
    <input type="hidden" name="id" value={id ?? ""} /><input type="hidden" name="version" value={version ?? ""} />
    <input type="hidden" name="values" value={JSON.stringify(v)} />
    <div className="flex min-w-0 flex-col gap-4">
      {state.error ? <ErrorState message={state.error} /> : null}
      <Card title="The service">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Name in English"><input className={field} required maxLength={80} value={v.name_en} onChange={set("name_en")} /></Field>
          <Field label="Name in French"><input className={field} maxLength={80} value={v.name_fr} onChange={set("name_fr")} /></Field>
          <Field label="What to know, in English" hint="What to have ready, other prices, deadlines."><textarea className={area} required rows={3} maxLength={400} value={v.hint_en} onChange={set("hint_en")} /></Field>
          <Field label="What to know, in French" hint="Say the same as the English."><textarea className={area} rows={3} maxLength={400} value={v.hint_fr} onChange={set("hint_fr")} /></Field>
          <Field label="Name in Kinyarwanda (optional)" hint="English is shown when this is empty."><input className={field} maxLength={80} value={v.name_rw} onChange={set("name_rw")} /></Field>
          <Field label="What to know, in Kinyarwanda (optional)"><input className={field} maxLength={400} value={v.hint_rw} onChange={set("hint_rw")} /></Field>
        </div>
      </Card>
      <Card title="Fee and how to get it">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Fee in RWF" hint="Leave empty if it varies."><input className={field} inputMode="numeric" maxLength={14} value={v.fee} onChange={set("fee")} /></Field>
          <Field label="Provided by"><input className={field} required maxLength={80} placeholder="RRA" value={v.provider} onChange={set("provider")} /></Field>
          <Field label="Official website" className="md:col-span-2"><input className={field} type="url" maxLength={500} placeholder="https://" value={v.url} onChange={set("url")} /></Field>
          <Field label="Menu code (optional)" hint="Only a code the organisation itself gives, such as *909#."><input className={`${field} font-mono`} maxLength={40} autoCorrect="off" spellCheck={false} value={v.menu_code} onChange={set("menu_code")} /></Field>
          <Field label="Category"><select className={field} required value={v.group_id} onChange={set("group_id")}><option value="">Choose a category</option>{groups.map((g) => <option key={g.id} value={g.id}>{g.en}</option>)}</select></Field>
          <Field label="Order (optional)" hint="Lower numbers come first in the category."><input className={field} inputMode="numeric" maxLength={5} value={v.position} onChange={set("position")} /></Field>
          {id ? <Field label="Why it changed (optional)"><input className={field} maxLength={200} value={v.reason} onChange={set("reason")} /></Field> : null}
        </div>
      </Card>
    </div>
    <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-20">
      <Card title="On the phone">
        <p className="text-sm font-medium">{v.name_en || "Name"}</p>
        <p className="text-xs text-text-3">{/^\d+$/.test(fee) ? feeText(Number(fee)) : "Fee varies"}</p>
        <p className="mt-2 text-sm text-text-2">{v.hint_en}</p>
        <p className="mt-2 text-xs text-text-3">Provided by {v.provider || "…"}</p>
        {v.menu_code ? <p className="mt-2 font-mono text-sm">Dial {v.menu_code}</p> : null}
      </Card>
      {canPublish && problem ? <p role="status" className="rounded-control bg-attention-soft px-3 py-2 text-sm text-attention-ink">{problem}</p> : null}
      <div className="flex flex-col gap-3">
        {canPublish ? <>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="checked" value="yes" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>I checked this against the official source.</span></label>
          <SubmitButton name="then" value="publish" disabled={!checked || !!problem} className={`${buttonCls} w-full disabled:opacity-50`}>Publish</SubmitButton>
        </> : null}
        {live ? null : <SubmitButton name="then" value="draft" className={`${ghostButtonCls} w-full`}>Save as a draft</SubmitButton>}
      </div>
    </aside>
  </form>;
}
