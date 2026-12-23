"use client";

import Link from "next/link";
import { useState } from "react";
import { DataTable, StatusPill, buttonCls, ghostButtonCls } from "../../../../components/ui/primitives";
import { SubmitButton } from "../../../../components/ui/SubmitButton";
import { NETWORKS, STATES, purposeLabel, type ConsoleCode } from "../../../../lib/console/ussd";
import { codesAction } from "./actions";

export function CodeTable({ codes, from, canPublish }: { codes: ConsoleCode[]; from: string; canPublish: boolean }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const pickable = codes.filter((c) => c.state !== "archived").map((c) => c.id);
  const all = pickable.length > 0 && picked.length === pickable.length;
  return <form action={codesAction}>
    <input type="hidden" name="from" value={from} />
    {canPublish ? <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : pickable)} />Select all on this page</label>
      {picked.length ? <>
        <span className="text-text-3">{picked.length} selected</span>
        <label className="flex items-center gap-2"><input type="checkbox" name="checked" value="yes" checked={checked} onChange={(e) => setChecked(e.target.checked)} />I checked these against the provider</label>
        <SubmitButton name="action" value="publish" disabled={!checked} className={`${buttonCls} disabled:opacity-50`}>Publish</SubmitButton>
        <SubmitButton name="action" value="pause" className={ghostButtonCls}>Pause</SubmitButton>
      </> : null}
    </div> : null}
    <DataTable caption="USSD codes" columns={[...(canPublish ? [""] : []), "Service", "Code", "Used for", "Networks", "Status"]}>
      {codes.map((c) => <tr key={c.id}>
        {canPublish ? <td className="w-10 px-3 py-2.5"><input type="checkbox" name="ids" value={c.id} aria-label={`Select ${c.name}`} disabled={c.state === "archived"} checked={picked.includes(c.id)}
          onChange={(e) => setPicked((old) => e.target.checked ? [...old, c.id] : old.filter((x) => x !== c.id))} /></td> : null}
        <td className="px-3 py-2.5"><Link href={`/platform/ussd/${c.id}`} className="font-medium text-accent hover:underline">{c.name}</Link><span className="block text-xs text-text-3">{c.provider_name}</span></td>
        <td className="px-3 py-2.5 font-mono text-[13px]">{c.code}</td>
        <td className="px-3 py-2.5 text-text-2">{c.intent ? purposeLabel(c.intent) : ""}</td>
        <td className="px-3 py-2.5 text-text-2">{c.networks.length ? c.networks.map((n) => NETWORKS[n] ?? n).join(", ") : "Any"}</td>
        <td className="px-3 py-2.5"><span className="flex flex-wrap gap-1"><StatusPill tone={STATES[c.state]?.tone}>{STATES[c.state]?.label ?? c.state}</StatusPill>
          {c.state === "published" && !c.verified_at ? <StatusPill tone="attention">Not checked</StatusPill> : null}
          {c.open_reports ? <StatusPill tone="danger">{c.open_reports} reported</StatusPill> : null}</span></td>
      </tr>)}
    </DataTable>
  </form>;
}
