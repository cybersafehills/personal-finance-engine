"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { StatusPill, ghostButtonCls } from "../../../../components/ui/primitives";
import { customerStatus, type ActionResult, type CustomerAction } from "../../../../lib/console/customer-accounts";
import { formatDateTime, PLAN_LABELS, timeAgo } from "../../../../lib/format";
import { ActionFields, ActionOutcome } from "./ActionFields";
import { runCustomerAction } from "./account-actions";

export type UserRow = {
  id: string; customer_ref: string; display_name: string | null; status: string; created_at: string;
  workspaces: number; top_plan: string | null; last_activity: string | null;
  // Present only for a role that may see customer emails.
  email?: string | null; store_subscription?: boolean; is_staff?: boolean;
};

const BULK: CustomerAction[] = ["pause", "suspend", "reactivate", "delete", "delete_now"];
const cell = "px-3 py-2.5";
const label = (r: UserRow) => r.display_name ?? r.email ?? r.customer_ref;

export function UserTable({ rows, showEmail, canAct }: { rows: UserRow[]; showEmail: boolean; canAct: boolean }) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [result, submit] = useActionState(async (previous: ActionResult, form: FormData) => {
    const next = await runCustomerAction(previous, form);
    if (next && "outcomes" in next) setSelected(new Set());
    return next;
  }, null);

  const selectable = rows.filter((r) => !r.is_staff);
  const chosen = selectable.filter((r) => selected.has(r.id));
  const all = selectable.length > 0 && chosen.length === selectable.length;
  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const columns = ["Customer", "Name", ...(showEmail ? ["Email"] : []), "Plan (assigned)", "Registered", "Last activity", "Workspaces", "Status"];

  return (
    <>
      {canAct && (chosen.length > 0 || result) ? (
        <div className="mb-3 space-y-3 rounded-control border border-border-strong bg-surface-muted p-3">
          <ActionOutcome result={result} />
          {chosen.length > 0 ? (
            <form action={submit} className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium" aria-live="polite">{chosen.length} selected</p>
                <button type="button" className={ghostButtonCls} onClick={() => setSelected(new Set())}>Clear selection</button>
              </div>
              {chosen.map((r) => (
                <span key={r.id} hidden>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name={`name:${r.id}`} value={label(r)} />
                </span>
              ))}
              <ActionFields actions={BULK} paying={chosen.filter((r) => r.store_subscription).map(label)} />
            </form>
          ) : null}
        </div>
      ) : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[36rem] text-left text-sm">
          <caption className="sr-only">Customers, newest first</caption>
          <thead>
            <tr className="border-b border-border bg-surface-muted text-[11px] uppercase tracking-wide text-text-3">
              {canAct ? (
                <th scope="col" className={cell}>
                  <input type="checkbox" aria-label="Select everyone on this page" checked={all}
                    onChange={() => setSelected(all ? new Set() : new Set(selectable.map((r) => r.id)))} />
                </th>
              ) : null}
              {columns.map((c) => <th key={c} scope="col" className={`whitespace-nowrap font-semibold ${cell}`}>{c}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-border [&>tr:hover]:bg-surface-hover">
            {rows.map((r) => {
              const status = customerStatus(r.status);
              return (
                <tr key={r.id}>
                  {canAct ? (
                    <td className={cell}>
                      <input type="checkbox" aria-label={r.is_staff ? `${label(r)} is console staff and cannot be selected` : `Select ${label(r)}`}
                        disabled={r.is_staff} checked={!r.is_staff && selected.has(r.id)} onChange={() => toggle(r.id)} />
                    </td>
                  ) : null}
                  <td className={`font-mono text-xs text-text-2 ${cell}`}>{r.customer_ref}</td>
                  <td className={cell}><Link href={`/customers/users/${r.id}`} className="font-medium text-accent hover:underline">{r.display_name ?? "Unnamed"}</Link></td>
                  {showEmail ? <td className={`text-text-2 ${cell}`}>{r.email ?? "None"}</td> : null}
                  <td className={`text-text-2 ${cell}`}>{r.top_plan ? (PLAN_LABELS[r.top_plan] ?? r.top_plan) : "—"}</td>
                  <td className={`whitespace-nowrap text-text-2 ${cell}`}>{formatDateTime(r.created_at)}</td>
                  <td className={`whitespace-nowrap text-text-2 ${cell}`} suppressHydrationWarning>{r.last_activity ? timeAgo(r.last_activity) : "None"}</td>
                  <td className={`text-text-2 ${cell}`}>{r.workspaces}</td>
                  <td className={cell}><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
