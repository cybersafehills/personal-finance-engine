import { DataTable, StatusPill, buttonCls, ghostButtonCls, type Tone } from "../../../../../components/ui/primitives";
import { formatDateTime } from "../../../../../lib/format";
import { cancelMfaReset, decideMfaReset } from "./actions";

export type MfaResetRow = {
  id: string; customer_id: string; customer_ref: string; ticket_ref: string; reason: string;
  status: string; requested_by: string; requested_by_email: string | null; decided_by_email: string | null;
  created_at: string; expires_at: string | null; used_at: string | null;
};
export type MfaResetList = { viewer_id: string; rows: MfaResetRow[] };

const TONE: Record<string, Tone> = { pending: "attention", approved: "info", used: "positive", rejected: "neutral", cancelled: "neutral", expired: "neutral" };

/** Two-step reset requests; `from` says which page a decision returns to. */
export function MfaResetTable({ list, canApprove, from }: { list: MfaResetList; canApprove: boolean; from: "customer" | "approvals" }) {
  return (
    <DataTable caption="Two-step reset requests" columns={["Customer", "Ticket", "Reason", "Requested by", "Status", "Action"]}>
      {list.rows.map((r) => {
        const open = r.status === "pending" || r.status === "approved";
        const hidden = (
          <>
            <input type="hidden" name="id" value={r.id} />
            <input type="hidden" name="customer" value={r.customer_id} />
            <input type="hidden" name="from" value={from} />
          </>
        );
        return (
          <tr key={r.id} className="align-top">
            <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.customer_ref}</td>
            <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.ticket_ref}</td>
            <td className="max-w-xs px-3 py-2.5 text-text-2">{r.reason}</td>
            <td className="px-3 py-2.5 text-xs text-text-3">{r.requested_by === list.viewer_id ? "You" : r.requested_by_email}</td>
            <td className="px-3 py-2.5">
              <StatusPill tone={TONE[r.status] ?? "neutral"}>{r.status}</StatusPill>
              {r.status === "approved" && r.expires_at ? <div className="text-[11px] text-text-3">until {formatDateTime(r.expires_at)}</div> : null}
            </td>
            <td className="px-3 py-2.5">
              {r.status === "pending" && canApprove && r.requested_by !== list.viewer_id ? (
                <form action={decideMfaReset} className="flex gap-2">
                  {hidden}
                  <button name="decision" value="approve" className={buttonCls}>Approve</button>
                  <button name="decision" value="reject" className={ghostButtonCls}>Reject</button>
                </form>
              ) : open ? (
                <form action={cancelMfaReset}>{hidden}<button className={ghostButtonCls}>Withdraw</button></form>
              ) : null}
            </td>
          </tr>
        );
      })}
    </DataTable>
  );
}
