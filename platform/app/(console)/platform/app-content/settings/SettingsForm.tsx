"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { Card, ErrorState, buttonCls, ghostButtonCls } from "../../../../../components/ui/primitives";
import { toSettings, type Group, type SettingValues } from "../../../../../lib/console/app-content";
import { saveSettings } from "../actions";
import { Field, field } from "../Field";

const CODES: [keyof SettingValues & string, string, string][] = [
  ["irembo_bill_mtn", "Irembo bill, paid with MTN", "{bill} is where the bill number goes."],
  ["irembo_bill_airtel", "Irembo bill, paid with Airtel", "{bill} is where the bill number goes."],
  ["ekash_code", "Send with eKash", "{receiver} and {amount} are filled in by the app."],
  ["airtel_menu", "Airtel Money menu", "Opened for Airtel payments the app cannot fill in."],
  ["balance_mtn", "MTN balance (optional)", "Empty hides the button."],
  ["balance_airtel", "Airtel balance (optional)", "Empty hides the button."],
];

export function SettingsForm({ version, initial, used, canPublish }: { version: number; initial: SettingValues; used: string[]; canPublish: boolean }) {
  const [v, setV] = useState(initial);
  const [checked, setChecked] = useState(false);
  const [state, action] = useActionState(saveSettings, { error: null });
  const parsed = toSettings(v);
  const set = (k: string, value: string) => setV((old) => ({ ...old, [k]: value }));
  const setGroups = (groups: Group[]) => setV((old) => ({ ...old, groups }));
  const move = (i: number) => { const g = [...v.groups]; [g[i - 1], g[i]] = [g[i], g[i - 1]]; setGroups(g); };
  return <form action={action}><fieldset disabled={!canPublish} className="flex flex-col gap-4">
    <input type="hidden" name="version" value={version} /><input type="hidden" name="values" value={JSON.stringify(v)} />
    {state.error ? <ErrorState message={state.error} /> : null}
    <Card title="Codes the app dials" subtitle="Dial a changed code on a real SIM before you publish it: people pay with these. The list of codes people browse is on the USSD codes page, so change it there too.">
      <div className="grid gap-3 md:grid-cols-2">{CODES.map(([k, label, hint]) => <Field key={k} label={label} hint={hint}>
        <input className={`${field} font-mono`} maxLength={80} autoCapitalize="none" autoCorrect="off" spellCheck={false} value={String(v[k])} onChange={(e) => set(k, e.target.value)} /></Field>)}</div>
    </Card>
    <Card title="Amounts and bill numbers">
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Suggested amounts above Send" hint="In RWF, with a comma between them: 500, 1000, 1500"><input className={field} maxLength={120} value={v.amounts} onChange={(e) => set("amounts", e.target.value)} /></Field>
        <Field label="Irembo bill numbers start with" hint="The app refuses a bill number that starts with anything else."><input className={field} maxLength={40} value={v.bill_starts} onChange={(e) => set("bill_starts", e.target.value)} /></Field>
        <Field label="Most eKash sends at a time, in RWF"><input className={field} inputMode="numeric" maxLength={14} value={v.ekash_limit} onChange={(e) => set("ekash_limit", e.target.value)} /></Field>
      </div>
    </Card>
    <Card title="Categories of government services" subtitle="In the order the app shows them. A category with services in it cannot be removed.">
      <ul className="flex flex-col gap-3">{v.groups.map((g, i) => <li key={g.id || `new-${i}`} className="grid items-end gap-3 md:grid-cols-[1fr_1fr_1fr_auto]">
        {(["en", "fr", "rw"] as const).map((l) => <Field key={l} label={{ en: "English", fr: "French", rw: "Kinyarwanda (optional)" }[l]}>
          <input className={field} maxLength={60} value={g[l] ?? ""} onChange={(e) => setGroups(v.groups.map((x, n) => n === i ? { ...x, [l]: e.target.value } : x))} /></Field>)}
        <span className="flex gap-2">
          <button type="button" disabled={i === 0} aria-label={`Move ${g.en || "this category"} up`} className={`${ghostButtonCls} disabled:opacity-50`} onClick={() => move(i)}>Up</button>
          <button type="button" disabled={used.includes(g.id) || v.groups.length === 1} aria-label={`Remove ${g.en || "this category"}`} className={`${ghostButtonCls} disabled:opacity-50`} onClick={() => setGroups(v.groups.filter((_, n) => n !== i))}>Remove</button>
        </span></li>)}</ul>
      {v.groups.length < 30 ? <button type="button" className={`${ghostButtonCls} mt-3`} onClick={() => setGroups([...v.groups, { id: "", en: "", fr: "" }])}>Add a category</button> : null}
    </Card>
    {canPublish ? <Card title="Publish">
      <Field label="Why it changed (optional)"><input className={field} name="reason" maxLength={200} /></Field>
      {parsed.ok ? null : <p role="status" className="mt-3 rounded-control bg-attention-soft px-3 py-2 text-sm text-attention-ink">{parsed.error}</p>}
      <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" name="checked" value="yes" checked={checked} onChange={(e) => setChecked(e.target.checked)} /><span>I checked these, and dialled every code I changed.</span></label>
      <SubmitButton disabled={!checked || !parsed.ok} className={`${buttonCls} mt-3 disabled:opacity-50`}>Publish</SubmitButton>
    </Card> : null}
  </fieldset></form>;
}
