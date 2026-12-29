"use client";

import { useActionState } from "react";
import { Card, DataTable } from "../../../../../components/ui/primitives";
import { customerStatus, type ActionResult, type CustomerAction } from "../../../../../lib/console/customer-accounts";
import { formatDate, formatDateTime } from "../../../../../lib/format";
import { ActionFields, ActionOutcome } from "../ActionFields";
import { runCustomerAction } from "../account-actions";

export type CustomerAccount = {
  email: string | null; status: string; is_staff: boolean; store_subscription: boolean; erase_on: string | null;
  holds: { id: string; kind: string; reason: string; ends_at: string | null; set_at: string; lifted_at: string | null; set_by_email: string | null }[];
};

const AVAILABLE: Record<string, CustomerAction[]> = {
  active: ["pause", "suspend", "delete", "delete_now"],
  paused: ["reactivate", "pause", "suspend", "delete", "delete_now"],
  suspended: ["reactivate", "pause", "delete", "delete_now"],
  deleting: ["reactivate", "delete_now"],
};

/** Pause, suspend, reactivate or delete this customer. Platform Owner only. */
export function AccountCard({ account, id, name }: { account: CustomerAccount; id: string; name: string }) {
  const [result, submit] = useActionState(runCustomerAction, null as ActionResult);
  return (
    <Card title="Account access" subtitle="Pause, suspend or delete this customer. Recorded in the audit log." className="mt-4">
      <div className="space-y-4">
        <ActionOutcome result={result} />
        {account.erase_on ? <p className="text-sm text-danger-ink">This account will be erased on {formatDate(account.erase_on)}.{account.status === "deleting" ? "" : " The customer asked for this."}</p> : null}
        {account.is_staff ? <p className="text-sm text-text-3">This person has console access, so their account cannot be changed here.</p> : (
          <form action={submit}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name={`name:${id}`} value={name} />
            <input type="hidden" name="from" value="customer" />
            <ActionFields actions={AVAILABLE[account.status] ?? AVAILABLE.suspended} paying={account.store_subscription ? [name] : []} />
          </form>
        )}
        {account.holds.length > 0 ? (
          <DataTable caption="Account access history" columns={["Status", "Set", "Ends", "Lifted", "Reason"]}>
            {account.holds.map((h) => (
              <tr key={h.id} className="align-top">
                <td className="px-3 py-2.5 capitalize">{customerStatus(h.kind).label}</td>
                <td className="px-3 py-2.5 text-text-2">{formatDateTime(h.set_at)}<div className="text-xs text-text-3">{h.set_by_email}</div></td>
                <td className="px-3 py-2.5 text-text-2">{h.ends_at ? formatDateTime(h.ends_at) : "—"}</td>
                <td className="px-3 py-2.5 text-text-2">{h.lifted_at ? formatDateTime(h.lifted_at) : "—"}</td>
                <td className="max-w-xs px-3 py-2.5 text-text-2">{h.reason}</td>
              </tr>
            ))}
          </DataTable>
        ) : null}
      </div>
    </Card>
  );
}
