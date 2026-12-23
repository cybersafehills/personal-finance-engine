"use client";

import { useActionState, useState, type ReactNode } from "react";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { Card, ErrorState, buttonCls, ghostButtonCls, inputCls } from "../../../../components/ui/primitives";
import { CATEGORIES, FIELD_KINDS, NETWORKS, PURPOSES, codeProblem, defaultCategory, fieldsFor, sampleCode, suggestReference, tidyCode, type ConsoleProvider, type Field as CodeField, type Values } from "../../../../lib/console/ussd";
import { saveCode } from "./actions";

const field = `${inputCls} w-full`, area = `${inputCls} h-auto w-full py-2`;
function Field({ label, hint, className = "", children }: { label: string; hint?: string; className?: string; children: ReactNode }) {
  return <label className={`block text-sm ${className}`}><span className="mb-1 block text-text-2">{label}</span>{children}{hint ? <span className="mt-1 block text-xs text-text-3">{hint}</span> : null}</label>;
}

/** Adds or changes one code, with the finished code shown as it is typed. */
export function CodeForm({ id, version, initial, providers, others, live, canPublish }: {
  id?: string; version?: number; initial: Values; providers: ConsoleProvider[]; others: { code: string; name: string; provider: string }[]; live: boolean; canPublish: boolean;
}) {
  const [v, setV] = useState(initial);
  // Category and reference follow the other answers until someone sets them.
  const [own, setOwn] = useState({ category: !!id, slug: !!id });
  const [checked, setChecked] = useState(false);
  const [state, action] = useActionState(saveCode, { error: null });
  const provider = providers.find((p) => p.id === v.provider_id);
  const code = tidyCode(v.code);
  const fields = fieldsFor(code, v.fields);
  const category = own.category ? v.category : defaultCategory(provider?.kind, v.intent);
  const slug = own.slug ? v.slug : provider && v.name ? suggestReference(provider.slug, v.name) : "";
  const problem = code ? codeProblem({ code, intent: v.intent, networks: v.networks, fields, providerKind: provider?.kind }) : null;
  const twin = others.find((o) => o.code === code);
  const set = (patch: Partial<Values>) => setV((old) => ({ ...old, ...patch }));
  const setField = (key: string, patch: Partial<CodeField>) => set({ fields: fields.map((f) => f.key === key ? { ...f, ...patch } : f) });
  const setStep = (i: number, text: string) => set({ steps: v.steps.map((s, n) => n === i ? { ...s, instruction_en: text } : s) });
  const unknownPurpose = v.intent && !PURPOSES.some((p) => p.value === v.intent);

  return <form action={action} className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
    <input type="hidden" name="id" value={id ?? ""} />
    <input type="hidden" name="version" value={version ?? ""} />
    <input type="hidden" name="live" value={live ? "yes" : "no"} />
    <input type="hidden" name="values" value={JSON.stringify({ ...v, code, fields, category, slug })} />
    <div className="flex min-w-0 flex-col gap-4">
      {state.error ? <ErrorState message={state.error} /> : null}
      <Card title="The code">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Provider" hint={v.intent.startsWith("pay_") ? "The company being paid, not the network people pay with." : undefined}><select className={field} required value={v.provider_id} onChange={(e) => {
            const next = providers.find((p) => p.id === e.target.value);
            set({ provider_id: e.target.value, ...(v.networks.length === 0 && next ? { networks: next.networks } : {}) });
          }}>
            <option value="">Choose a provider</option>
            {providers.map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === "active" ? "" : " (hidden)"}</option>)}
          </select></Field>
          <Field label="Name" hint="What people read, for example Check balance."><input className={field} required maxLength={100} value={v.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="Code" hint="Put what people fill in between braces: *182*1*1*{phone}*{amount}#" className="md:col-span-2">
            <input className={`${field} font-mono`} required maxLength={160} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={v.code} onChange={(e) => set({ code: e.target.value })} onBlur={() => set({ code })} placeholder="*182#" />
          </Field>
          <Field label="Used for" hint="The app uses this to find the right code when someone pays."><select className={field} value={v.intent} onChange={(e) => set({ intent: e.target.value })}>
            {PURPOSES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            {unknownPurpose ? <option value={v.intent}>{v.intent}</option> : null}
          </select></Field>
          <fieldset className="text-sm"><legend className="mb-1 text-text-2">Works on</legend>
            <div className="flex h-9 items-center gap-4">{Object.entries(NETWORKS).map(([k, label]) => <label key={k} className="flex items-center gap-2">
              <input type="checkbox" checked={v.networks.includes(k)} onChange={(e) => set({ networks: e.target.checked ? [...v.networks, k] : v.networks.filter((n) => n !== k) })} />{label}</label>)}</div>
            <p className="mt-1 text-xs text-text-3">Leave both empty if any SIM can dial it.</p>
          </fieldset>
        </div>
        {problem ? <p role="status" className="mt-3 rounded-control bg-attention-soft px-3 py-2 text-sm text-attention-ink">{problem}</p> : null}
        {twin ? <p role="status" className="mt-3 rounded-control bg-info-soft px-3 py-2 text-sm text-info-ink">{twin.provider}: {twin.name} already uses this code.</p> : null}
      </Card>

      {fields.length ? <Card title="What people fill in" subtitle="One line for each {field} in the code. The PIN is never asked for here.">
        <ul className="flex flex-col gap-4">{fields.map((f) => <li key={f.key} className="grid gap-3 md:grid-cols-3">
          <Field label={`{${f.key}} is called`}><input className={field} required maxLength={60} value={f.label_en} onChange={(e) => setField(f.key, { label_en: e.target.value })} /></Field>
          <Field label="Type"><select className={field} value={f.kind} onChange={(e) => setField(f.key, { kind: e.target.value, format_regex: FIELD_KINDS[e.target.value].regex, format_hint_en: FIELD_KINDS[e.target.value].hint })}>
            {Object.entries(FIELD_KINDS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}
          </select></Field>
          <Field label="Help text (optional)"><input className={field} maxLength={120} value={f.format_hint_en} onChange={(e) => setField(f.key, { format_hint_en: e.target.value })} /></Field>
        </li>)}</ul>
      </Card> : null}

      <Card title="What people read">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Description (optional)" className="md:col-span-2"><textarea className={area} rows={2} maxLength={500} value={v.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <Field label="Caution (optional)" hint="Shown before they dial." className="md:col-span-2"><textarea className={area} rows={2} maxLength={500} value={v.caution} onChange={(e) => set({ caution: e.target.value })} /></Field>
          <Field label="Name in Kinyarwanda (optional)"><input className={field} maxLength={100} value={v.name_rw} onChange={(e) => set({ name_rw: e.target.value })} /></Field>
          <Field label="Description in Kinyarwanda (optional)"><input className={field} maxLength={500} value={v.description_rw} onChange={(e) => set({ description_rw: e.target.value })} /></Field>
        </div>
        <p className="mt-4 text-sm text-text-2">Steps (optional)</p>
        <ol className="mt-2 flex flex-col gap-2">{v.steps.map((s, i) => <li key={i} className="flex items-center gap-2">
          <input aria-label={`Step ${i + 1}`} className={field} maxLength={300} value={s.instruction_en} onChange={(e) => setStep(i, e.target.value)} />
          <button type="button" aria-label={`Remove step ${i + 1}`} className={ghostButtonCls} onClick={() => set({ steps: v.steps.filter((_, n) => n !== i) })}>Remove</button>
        </li>)}</ol>
        {v.steps.length < 12 ? <button type="button" className={`${ghostButtonCls} mt-2`} onClick={() => set({ steps: [...v.steps, { instruction_en: "", instruction_rw: "" }] })}>Add a step</button> : null}
      </Card>

      <Card title="Records">
        <div className="grid gap-3 md:grid-cols-2">
          <Field label="Category"><select className={field} value={category} onChange={(e) => { setOwn({ ...own, category: true }); set({ category: e.target.value }); }}>
            {Object.entries(CATEGORIES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}</select></Field>
          <Field label="Reference" hint={id ? "Fixed once saved." : "Filled in for you. It cannot be changed later."}><input className={field} required disabled={!!id} maxLength={80} value={slug} onChange={(e) => { setOwn({ ...own, slug: true }); set({ slug: e.target.value.toLowerCase() }); }} /></Field>
          <Field label="Where it came from (optional)"><input className={field} maxLength={100} placeholder="Provider website" value={v.source_label} onChange={(e) => set({ source_label: e.target.value })} /></Field>
          <Field label="Link (optional)"><input className={field} type="url" maxLength={500} placeholder="https://" value={v.source_url} onChange={(e) => set({ source_url: e.target.value })} /></Field>
          <Field label="Check again on (optional)"><input className={field} type="date" value={v.review_due} onChange={(e) => set({ review_due: e.target.value })} /></Field>
          {id ? <Field label="Why it changed (optional)"><input className={field} maxLength={200} value={v.reason} onChange={(e) => set({ reason: e.target.value })} /></Field> : null}
        </div>
      </Card>
    </div>

    <aside className="flex flex-col gap-4 self-start lg:sticky lg:top-20">
      <Card title="On the phone">
        <p className="text-sm font-medium">{v.name || "Name"}</p>
        <p className="text-xs text-text-3">{provider?.name ?? "Provider"}</p>
        {fields.map((f) => <p key={f.key} className="mt-2 text-sm text-text-2">{f.label_en}: {FIELD_KINDS[f.kind].sample}</p>)}
        <p className="mt-3 break-all rounded-control bg-surface-muted px-3 py-2 font-mono text-base">{code ? sampleCode(code, fields) : "*182#"}</p>
        {fields.length ? <p className="mt-1 text-xs text-text-3">Example values.</p> : null}
      </Card>
      <div className="flex flex-col gap-3">
        {canPublish ? <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="checked" value="yes" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>I checked this code against the provider or by dialling it.</span></label> : null}
        {live ? <SubmitButton disabled={!checked} className={`${buttonCls} w-full disabled:opacity-50`}>Save and update phones</SubmitButton> : <>
          {canPublish ? <SubmitButton name="then" value="publish" disabled={!checked || !!problem} className={`${buttonCls} w-full disabled:opacity-50`}>Save and publish</SubmitButton> : null}
          <SubmitButton name="then" value="draft" className={`${canPublish ? ghostButtonCls : buttonCls} w-full`}>Save as draft</SubmitButton>
        </>}
      </div>
    </aside>
  </form>;
}
