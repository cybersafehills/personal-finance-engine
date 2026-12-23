"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "../../../../../components/ui/SubmitButton";
import { Card, DataTable, ErrorState, StatusPill, buttonCls, ghostButtonCls, inputCls } from "../../../../../components/ui/primitives";
import { CATEGORIES, PROVIDER_KINDS, PURPOSES, TEMPLATE_CSV } from "../../../../../lib/console/ussd";
import { importCodes, type ImportState } from "../actions";

const START: ImportState = { text: "", error: null, lines: [], live: 0 };
const STATUS = { new: ["New", "positive"], change: ["Change", "info"], same: ["Same", "neutral"], error: ["Fix this", "danger"] } as const;

export function ImportForm({ canPublish }: { canPublish: boolean }) {
  const [text, setText] = useState("");
  const [checked, setChecked] = useState(false);
  const [state, action] = useActionState(importCodes, START);
  // Results belong to the text that was checked; editing it asks for a new check.
  const current = state.lines.length > 0 && state.text === text;
  const errors = state.lines.filter((l) => l.status === "error").length;
  const ready = current && errors === 0;
  const changing = state.lines.filter((l) => l.status === "change").length;
  const added = state.lines.filter((l) => l.status === "new").length;

  return <form action={action} className="flex flex-col gap-4">
    {state.error && state.text === text ? <ErrorState message={state.error} /> : null}
    <Card title="Your list" subtitle="The first row names the columns. Provider, name and code are needed; the rest are optional."
      action={<a className={ghostButtonCls} download="ussd-codes-example.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(TEMPLATE_CSV)}`}>Example file</a>}>
      <textarea name="text" aria-label="Rows to add" rows={10} spellCheck={false} className={`${inputCls} h-auto w-full whitespace-pre py-2 font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)}
        placeholder={"provider\tname\tcode\nExample Bank\tCheck balance\t*123*1#"} />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <SubmitButton name="then" value="check" disabled={!text.trim()} className={`${ready ? ghostButtonCls : buttonCls} disabled:opacity-50`}>Check the list</SubmitButton>
        <label className="text-sm text-text-2">or choose a CSV file <input type="file" accept=".csv,.tsv,.txt,text/csv" className="ml-1 text-xs" onChange={(e) => { const f = e.target.files?.[0]; if (f) void f.text().then((t) => setText(t.replace(/\r\n?/g, "\n"))); }} /></label>
      </div>
      <details className="mt-4 text-sm text-text-2"><summary className="cursor-pointer">What each column accepts</summary>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>code: put what people fill in between braces, such as *182*1*1*{"{phone}"}*{"{amount}"}#. Use {"{meter}"}, {"{account}"} or {"{bill}"} for the number of a bill.</li>
          <li>purpose: {PURPOSES.filter((p) => p.value).map((p) => p.label).join("; ")}.</li>
          <li>networks: MTN, Airtel or both. Empty uses the provider&apos;s own.</li>
          <li>category: {Object.values(CATEGORIES).join("; ")}.</li>
          <li>provider type: only for a new provider. {Object.values(PROVIDER_KINDS).join("; ")}.</li>
          <li>reference: only to change a code whose name is changing too.</li>
        </ul></details>
    </Card>
    {current ? <Card title={errors ? `${errors} of ${state.lines.length} rows need fixing` : `${added} to add, ${changing} to change`} padded={false}>
      <DataTable caption="Rows found" columns={["Row", "Provider", "Name", "Code", "Result"]}>
        {[...state.lines].sort((a, b) => Number(b.status === "error") - Number(a.status === "error")).map((l) => <tr key={l.line}>
          <td className="px-3 py-2 tabular-nums text-text-3">{l.line}</td><td className="px-3 py-2">{l.provider}</td><td className="px-3 py-2">{l.name}</td><td className="px-3 py-2 font-mono text-[13px]">{l.code}</td>
          <td className="px-3 py-2"><StatusPill tone={STATUS[l.status][1]}>{STATUS[l.status][0]}</StatusPill>{l.note ? <span className="ml-2 text-xs text-text-2">{l.note}</span> : null}</td>
        </tr>)}
      </DataTable>
    </Card> : null}
    {ready ? <div className="flex flex-wrap items-center gap-3 text-sm">
      {canPublish ? <><label className="flex items-center gap-2"><input type="checkbox" name="checked" value="yes" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I checked these codes against the providers</label>
        <SubmitButton name="then" value="publish" disabled={!checked} className={`${buttonCls} disabled:opacity-50`}>Add and publish</SubmitButton></> : null}
      {state.live === 0 ? <SubmitButton name="then" value="draft" className={ghostButtonCls}>Add as drafts</SubmitButton>
        : <span className="text-text-3">{state.live} of these are live now, so {canPublish ? "this list can only be published." : "the Platform Owner has to add this list."}</span>}
    </div> : null}
  </form>;
}
