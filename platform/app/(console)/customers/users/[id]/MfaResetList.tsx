import { DataTable, StatusPill, buttonCls, ghostButtonCls, type Tone } from "../../../../../components/ui/primitives";
import { formatDateTime } from "../../../../../lib/format";
import { approveMfaReset, cancelMfaReset } from "./actions";

export type MfaResetRow = {
  id: string; customer_ref: string; ticket_ref: string; reason: string; status: string;
  verification_methods: string[]; escalation_reasons: string[];
  requested_by: string; requested_by_email: string | null; approved_by_email: string | null;
  created_at: string; expires_at: string | null; used_at: string | null;
};
export type MfaResetList = { viewer_id: string; rows: MfaResetRow[] };

export const VERIFICATION_METHODS: Record<string, string> = {
  registered_phone_callback: "Called back on the number already on file",
  video_identity_check: "Video identity check",
  in_person_identity_check: "In-person identity check",
  registered_email_reply: "Reply from the registered email address",
  account_history_questions: "Answered questions about account history",
};
const ESCALATION: Record<string, string> = {
  manages_others: "Manages other people's workspace",
  recent_reset: "Reset in the last 30 days",
  recovery_code_guessing: "Recent recovery-code guessing",
  recent_password_or_email_change: "Recent password or email change",
  flagged_by_staff: "Flagged by staff",
};
const TONE: Record<string, Tone> = { pending_approval: "attention", approved: "info", used: "positive", cancelled: "neutral", expired: "neutral" };

/** Two-step resets, newest first. */
export function MfaResetTable({ list, customer, canApprove, canRevoke, from }: {
  list: MfaResetList; customer?: string; canApprove: boolean; canRevoke: boolean; from?: "approvals";
}) {
  return (
    <DataTable caption="Two-step resets" columns={["Ticket", "Checks", "Requested by", "Status", "Action"]}>
      {list.rows.map((r) => {
        const open = r.status === "approved" || r.status === "pending_approval";
        return (
          <tr key={r.id} className="align-top">
            <td className="px-3 py-2.5 font-mono text-xs text-text-2">{r.ticket_ref}{customer ? null : <div className="text-text-3">{r.customer_ref}</div>}</td>
            <td className="max-w-xs px-3 py-2.5 text-text-2">
              {r.reason}
              <div className="text-[11px] text-text-3">{r.verification_methods.map((m) => VERIFICATION_METHODS[m] ?? m).join(" · ")}</div>
              {r.escalation_reasons.length ? <div className="text-[11px] text-text-3">Second approver: {r.escalation_reasons.map((m) => ESCALATION[m] ?? m).join(" · ")}</div> : null}
            </td>
            <td className="px-3 py-2.5 text-xs text-text-3">
              {r.requested_by === list.viewer_id ? "You" : r.requested_by_email}
              {r.approved_by_email ? <div>Approved by {r.approved_by_email}</div> : null}
            </td>
            <td className="px-3 py-2.5">
              <StatusPill tone={TONE[r.status] ?? "neutral"}>{r.status.replace("_", " ")}</StatusPill>
              {open && r.expires_at ? <div className="text-[11px] text-text-3">until {formatDateTime(r.expires_at)}</div> : null}
            </td>
            <td className="px-3 py-2.5">
              <div className="flex gap-2">
                {r.status === "pending_approval" && canApprove && r.requested_by !== list.viewer_id ? (
                  <form action={approveMfaReset}>
                    <input type="hidden" name="id" value={r.id} />
                    <button className={buttonCls}>Approve</button>
                  </form>
                ) : null}
                {open && canRevoke ? (
                  <form action={cancelMfaReset}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="customer" value={customer ?? ""} />
                    <input type="hidden" name="from" value={from ?? ""} />
                    <button className={ghostButtonCls}>Withdraw</button>
                  </form>
                ) : null}
              </div>
            </td>
          </tr>
        );
      })}
    </DataTable>
  );
}
