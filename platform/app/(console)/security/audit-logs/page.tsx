import Link from "next/link";
import {
  buttonCls,
  ghostButtonCls,
  inputCls,
  Card,
  DataTable,
  EmptyState,
  ErrorState,
  PageHeader,
  StatusPill,
  type Tone,
} from "../../../../components/ui/primitives";
import { auditView, consoleRpc, requireSession } from "../../../../lib/console/access";
import { can, isRole, ROLE_LABELS } from "../../../../lib/console/permissions";
import { filterAudit, FILTER_WINDOW, isFiltered, parseAuditFilter, withParams } from "../../../../lib/console/filters";
import { formatDateTime } from "../../../../lib/format";
import { ROLES } from "../../../../lib/console/permissions";
import { SubmitButton } from "../../../../components/ui/SubmitButton";

export const metadata = { title: "Audit Logs" };

type Row = {
  id: string;
  created_at: string;
  actor_role: string | null;
  actor_ref: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  outcome: "success" | "denied" | "failed";
  reason: string | null;
  correlation_id: string;
};
const TONE: Record<Row["outcome"], Tone> = { success: "positive", denied: "danger", failed: "attention" };
const PAGE = 50;

export default async function AuditLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string; q?: string; outcome?: string; role?: string; corr?: string }>;
}) {
  const session = await requireSession();
  if (!can(session.access, "view_audit_logs")) {
    return (
      <>
        <PageHeader title="Audit Logs" />
        <ErrorState message="Your role does not include access to audit logs." />
      </>
    );
  }
  const sp = await searchParams;
  const { before } = sp;
  const filter = parseAuditFilter(sp);
  const filtered = isFiltered(filter);
  const here = (over: Partial<Record<keyof typeof filter, string>> = {}) =>
    withParams("/security/audit-logs", { ...filter, ...over });
  const parsed = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;

  // Reading the audit trail is itself an audited action (first page only, so
  // paging does not flood the log).
  if (!parsed) await auditView(session, "audit_log.viewed", "audit-logs");

  const res = await consoleRpc<Row[]>(session, "console_audit_log", {
    p_limit: filtered ? FILTER_WINDOW : PAGE,
    p_before: parsed,
  });
  const loaded = res.ok ? res.data : [];
  const rows = filterAudit(loaded, filter);

  return (
    <>
      <PageHeader
        title="Audit Logs"
        subtitle="Append-only record of console activity. Entries cannot be edited or deleted."
      />
      <form action="/security/audit-logs" className="mb-3 flex flex-wrap items-end gap-2" role="search">
        <label className="flex min-w-[14rem] flex-1 flex-col gap-1 text-xs text-text-2">Search action, target or reason
          <input name="q" defaultValue={filter.q} placeholder="e.g. waitlist.viewed" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Outcome
          <select name="outcome" defaultValue={filter.outcome} className={inputCls}>
            <option value="">Any</option><option value="success">Success</option><option value="denied">Denied</option><option value="failed">Failed</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-text-2">Actor role
          <select name="role" defaultValue={filter.role} className={inputCls}>
            <option value="">Any</option>
            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </label>
        {filter.corr ? <input type="hidden" name="corr" value={filter.corr} /> : null}
        <SubmitButton native className={buttonCls}>Filter</SubmitButton>
        {filtered ? <Link href="/security/audit-logs" className={ghostButtonCls}>Clear</Link> : null}
      </form>
      {filtered ? (
        <p className="mb-3 text-xs text-text-2" role="status">
          Showing {rows.length} of the newest {loaded.length} events loaded
          {filter.corr ? <> · same request <span className="font-mono">{filter.corr.slice(0, 8)}</span></> : null}. Filters narrow the loaded window, not the full history.
        </p>
      ) : null}
      <Card>
        {!res.ok ? (
          <ErrorState message="Audit log could not be loaded." />
        ) : rows.length === 0 ? (
          <EmptyState message={filtered ? "No loaded events match these filters." : "No audit events recorded yet."} />
        ) : (
          <>
            <DataTable
              caption="Console audit events, newest first"
              columns={["Time", "Actor", "Action", "Target", "Outcome", "Reason", "Correlation"]}
            >
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="whitespace-nowrap px-2 py-2 text-text-2">{formatDateTime(r.created_at)}</td>
                  <td className="px-2 py-2 text-xs">
                    {r.actor_role && isRole(r.actor_role) ? <Link href={here({ role: r.actor_role })} className="hover:text-accent hover:underline" title="Show only this role">{ROLE_LABELS[r.actor_role]}</Link> : "—"}
                    {r.actor_ref ? <span className="ml-1 font-mono text-text-3">{r.actor_ref}</span> : null}
                  </td>
                  <td className="px-2 py-2 font-mono text-xs"><Link href={here({ q: r.action, corr: "" })} className="hover:text-accent hover:underline" title="Show every event with this action">{r.action}</Link></td>
                  <td className="px-2 py-2 text-xs text-text-2">
                    {[r.target_type, r.target_id].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-2 py-2"><Link href={here({ outcome: r.outcome })} title={`Show only ${r.outcome} events`}><StatusPill tone={TONE[r.outcome]}>{r.outcome}</StatusPill></Link></td>
                  <td className="px-2 py-2 text-xs text-text-2">{r.reason ?? "—"}</td>
                  <td className="px-2 py-2 font-mono text-[11px]"><Link href={here({ corr: r.correlation_id.slice(0, 8) })} className="text-text-3 hover:text-accent hover:underline" title="Show every event from this request">{r.correlation_id.slice(0, 8)}</Link></td>
                </tr>
              ))}
            </DataTable>
            {!filtered && res.data.length === PAGE ? (
              <div className="mt-3 text-right">
                <Link
                  href={`/security/audit-logs?before=${encodeURIComponent(res.data[res.data.length - 1].created_at)}`}
                  className="text-sm text-accent underline"
                >
                  Older events →
                </Link>
              </div>
            ) : null}
          </>
        )}
      </Card>
    </>
  );
}
