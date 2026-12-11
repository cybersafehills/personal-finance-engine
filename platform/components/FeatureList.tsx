"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Feature } from "../lib/console/controls";
import { Card, inputCls, StatusPill } from "./ui/primitives";

type State = "all" | "on" | "off";

// The whole registry is already loaded, so filtering is instant and exact.
export function FeatureList({ features }: { features: Feature[] }) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<State>("all");
  const [owner, setOwner] = useState<"all" | "console" | "release">("all");

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return features.filter((f) =>
      (state === "all" || (state === "on") === f.on) &&
      (owner === "all" || f.managedBy === owner) &&
      (!needle || `${f.label} ${f.detail} ${f.area}`.toLowerCase().includes(needle)));
  }, [features, q, state, owner]);
  const areas = [...new Set(visible.map((f) => f.area))];
  const chip = (active: boolean) => `rounded-full border px-3 py-1 text-xs font-medium ${active ? "border-accent bg-accent text-accent-fg" : "border-border-strong text-text-2 hover:bg-surface-hover"}`;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="search">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search switches" aria-label="Search switches" className={`${inputCls} min-w-[14rem] flex-1`} />
        <div className="flex gap-1.5" role="group" aria-label="State">
          {(["all", "on", "off"] as const).map((s) => <button key={s} type="button" aria-pressed={state === s} onClick={() => setState(s)} className={chip(state === s)}>{s === "all" ? "All" : s === "on" ? "On" : "Off"}</button>)}
        </div>
        <div className="flex gap-1.5" role="group" aria-label="Who changes it">
          {([["all", "Anyone"], ["console", "Console"], ["release", "Release"]] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={owner === k} onClick={() => setOwner(k)} className={chip(owner === k)}>{l}</button>)}
        </div>
      </div>
      <p className="mb-3 text-xs text-text-2" role="status">{visible.length} of {features.length} switches</p>
      {visible.length === 0 ? <p className="rounded-card border border-dashed border-border p-6 text-center text-sm text-text-3">No switch matches these filters.</p> : (
        <div className="flex flex-col gap-4">
          {areas.map((area) => (
            <Card key={area} title={area} padded={false}>
              <ul className="divide-y divide-border">
                {visible.filter((f) => f.area === area).map((f) => (
                  <li key={f.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="min-w-0 flex-1"><span className="block font-medium">{f.label}</span><span className="block text-xs text-text-3">{f.detail}</span></span>
                    <span className="flex items-center gap-3">
                      <StatusPill tone={f.on ? "positive" : "neutral"}>{f.on ? "On" : "Off"}</StatusPill>
                      {f.manageHref ? <Link href={f.manageHref} className="text-xs font-medium text-accent hover:underline">{f.managedBy === "console" ? "Manage" : "Details"}</Link> : null}
                      <span className="w-24 text-right text-xs text-text-3">{f.managedBy === "console" ? "Console" : "Release action"}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
