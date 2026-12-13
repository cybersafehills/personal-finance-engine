import { DataTable, StatusPill, ghostButtonCls, type Tone } from "../../../../../components/ui/primitives";
import { formatDateTime } from "../../../../../lib/format";
import { cancelMfaReset } from "./actions";

export type MfaResetRow = {
  id: string; ticket_ref: string; reason: string; status: string;
  requested_by: string; requested_by_email: string | null;
  created_at: string; expires_at: string | null; used_at: string | null;
};
export type MfaResetList = { viewer_id: string; rows: MfaResetRow[] };

const TONE: Record<string, Tone> = { approved: "info", used: "positive", cancelled: "neutral", expired: "neutral" };

/** This customer's two-step resets, newest first. */
export function MfaResetTable({ list, customer }: { list: MfaResetList; customer: string }) {
  return (
    <DataTable caption="Two-step resets" columns={["Ticket", "Reason", "Approved by", "Status", "Action"]}>
      {list.rows.map((r) => (
        <tr key={r.id} className="align-top">
          <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.ticket_ref}</td>
          <td className="max-w-xs px-3 py-2.5 text-text-2">{r.reason}</td>
          <td className="px-3 py-2.5 text-xs text-text-3">{r.requested_by === list.viewer_id ? "You" : r.requested_by_email}</td>
          <td className="px-3 py-2.5">
            <StatusPill tone={TONE[r.status] ?? "neutral"}>{r.status}</StatusPill>
            {r.status === "approved" && r.expires_at ? <div className="text-[11px] text-text-3">until {formatDateTime(r.expires_at)}</div> : null}
          </td>
          <td className="px-3 py-2.5">
            {r.status === "approved" ? (
              <form action={cancelMfaReset}>
                <input type="hidden" name="id" value={r.id} />
                <input type="hidden" name="customer" value={customer} />
                <button className={ghostButtonCls}>Withdraw</button>
              </form>
            ) : null}
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
