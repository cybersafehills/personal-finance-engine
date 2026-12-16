import Link from "next/link";
import { notFound } from "next/navigation";
import { Flash } from "../../../../../../components/ui/Flash";
import { Card, ErrorState, PageHeader, StatusPill, buttonCls, ghostButtonCls, inputCls } from "../../../../../../components/ui/primitives";
import { SubmitButton } from "../../../../../../components/ui/SubmitButton";
import { consoleRpc, requireSession } from "../../../../../../lib/console/access";
import { formatDateTime, humanizeAction, timeAgo } from "../../../../../../lib/format";
import { addRequestNote, assignRequest, replyToCustomer, resolveRequest, setRequestStatus } from "../actions";

export const metadata = { title: "In-app request" };

type Msg = { id: string; author: "customer" | "staff"; kind: string; body: string; created_at: string; staff_email: string | null };
type Ev = { id: string; kind: string; actor_role: string | null; actor_email: string | null; body: string | null; from_status: string | null; to_status: string | null; assignee_email: string | null; created_at: string };
type Req = {
  id: string; ref: string; subject: string; category: string; priority: string; status: string; created_at: string; updated_at: string; resolved_at: string | null;
  resolution_summary: string | null; reopen_count: number; assigned_to: string | null; assignee_email: string | null; customer_ref: string;
  context: { platform?: string; app_version?: string; screen?: string } | null;
  account: { email_masked: string | null; created_at: string | null; email_verified: boolean };
  messages: Msg[]; events: Ev[];
};
type Assignee = { user_id: string; email: string; role: string };
const TONE: Record<string, "info" | "neutral" | "danger" | "positive"> = { open: "info", in_progress: "info", waiting: "neutral", escalated: "danger", resolved: "positive", closed: "neutral" };
const STATUS_CHOICES: Record<string, string[]> = {
  open: ["in_progress", "escalated", "closed"],
  in_progress: ["open", "escalated", "closed"],
  waiting: ["open", "in_progress", "escalated", "closed"],
  escalated: ["in_progress", "closed"],
  resolved: ["open", "closed"],
  closed: ["open"],
};

export default async function InAppRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const sp = await searchParams;
  const session = await requireSession();
  const [t, a] = await Promise.all([
    consoleRpc<Req>(session, "console_support_in_app_get", { p_id: id }),
    consoleRpc<Assignee[]>(session, "console_support_in_app_assignees"),
  ]);
  if (!t.ok) return (<><PageHeader title="Request" /><ErrorState message="This request could not be loaded. It may not exist, or you may not have access." /></>);
  const k = t.data;
  const assignees = a.ok ? a.data : [];
  const me = assignees.find((p) => p.email === session.email) ?? null;
  const open = !["resolved", "closed"].includes(k.status);
  const replyToken = crypto.randomUUID();
  const resolveToken = crypto.randomUUID();

  return (
    <>
      <Link href="/customers/support/requests" className="mb-3 inline-flex text-sm text-text-3 hover:text-text">← In-app requests</Link>
      <PageHeader title={k.subject} subtitle={`${k.ref} · ${humanizeAction(k.category)} · customer ${k.customer_ref}`} actions={<StatusPill tone={TONE[k.status]}>{k.status.replace("_", " ")}</StatusPill>} />
      <Flash ok={sp.ok} err={sp.err} />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-4">
          <Card title="Conversation" subtitle="This is what the customer sees. Replies are sent to them and cannot be edited.">
            <ol className="space-y-3" aria-label="Conversation">
              {k.messages.map((m) => (
                <li key={m.id} className={`rounded-control px-3 py-2 text-sm ${m.author === "customer" ? "bg-surface-muted" : "border border-border bg-surface"}`}>
                  <p className="mb-1 text-xs text-text-3">{m.author === "customer" ? "Customer" : (m.staff_email ?? "Support")}{m.kind === "resolution" ? " · resolution summary" : ""} · {formatDateTime(m.created_at)}</p>
                  <p className="whitespace-pre-wrap break-words">{m.body}</p>
                </li>
              ))}
            </ol>
          </Card>
          {open ? (
            <Card title="Reply to the customer" subtitle="Never ask for a password, PIN, verification code or full card number.">
              <form action={replyToCustomer} className="space-y-2">
                <input type="hidden" name="id" value={k.id} /><input type="hidden" name="token" value={replyToken} />
                <textarea name="body" required maxLength={4000} rows={5} className={`${inputCls} h-auto w-full py-2`} aria-label="Reply" />
                <div className="flex flex-wrap items-end gap-2">
                  <label className="flex flex-col gap-1 text-xs text-text-2">After sending
                    <select name="next" defaultValue="waiting" className={inputCls}><option value="waiting">Waiting for the customer</option><option value="in_progress">Still working on it</option></select></label>
                  <SubmitButton className={buttonCls}>Send reply</SubmitButton>
                </div>
              </form>
            </Card>
          ) : null}
          {open ? (
            <Card title="Resolve" subtitle="The summary is shown to the customer as the resolution.">
              <form action={resolveRequest} className="space-y-2">
                <input type="hidden" name="id" value={k.id} /><input type="hidden" name="token" value={resolveToken} />
                <textarea name="summary" required minLength={10} maxLength={2000} rows={3} className={`${inputCls} h-auto w-full py-2`} aria-label="Resolution summary" />
                <SubmitButton className={ghostButtonCls}>Resolve with this summary</SubmitButton>
              </form>
            </Card>
          ) : null}
          <Card title="Internal notes and timeline" subtitle="Staff only. The customer never sees this, and entries cannot be edited or removed.">
            <ol className="space-y-3">
              {k.events.map((e) => (
                <li key={e.id} className="text-sm">
                  <span className="font-medium">{e.kind === "created" ? "Request opened" : e.kind === "note" ? "Internal note" : e.kind === "customer_message" ? "Customer wrote" : e.kind === "staff_reply" ? "Staff replied" : e.kind === "assignment" ? `Assigned to ${e.assignee_email ?? "nobody"}` : `Status: ${e.from_status?.replace("_", " ")} → ${e.to_status?.replace("_", " ")}`}</span>
                  <span className="ml-2 text-xs text-text-3">{e.actor_email ?? e.actor_role} · {formatDateTime(e.created_at)}</span>
                  {e.body ? <p className="mt-1 whitespace-pre-wrap rounded-control bg-surface-muted px-3 py-2 text-text-2">{e.body}</p> : null}
                </li>
              ))}
            </ol>
            <form action={addRequestNote} className="mt-4 space-y-2">
              <input type="hidden" name="id" value={k.id} />
              <textarea name="body" required maxLength={2000} rows={2} className={`${inputCls} h-auto w-full py-2`} aria-label="Internal note" />
              <SubmitButton className={ghostButtonCls}>Add internal note</SubmitButton>
            </form>
          </Card>
        </div>
        <div className="space-y-4">
          <Card title="Account">
            <dl className="text-sm">
              <div className="flex justify-between gap-3 border-b border-border py-2"><dt className="text-text-3">Email</dt><dd className="font-mono text-xs">{k.account.email_masked ?? "—"}</dd></div>
              <div className="flex justify-between gap-3 border-b border-border py-2"><dt className="text-text-3">Verified</dt><dd>{k.account.email_verified ? "Yes" : "No"}</dd></div>
              <div className="flex justify-between gap-3 py-2"><dt className="text-text-3">Joined</dt><dd>{k.account.created_at ? formatDateTime(k.account.created_at) : "—"}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-text-3">Enough to recognise the account. Staff cannot act as the customer or see their finances from here.</p>
            {k.context ? <p className="mt-2 text-xs text-text-2">Customer chose to share: {Object.values(k.context).join(" · ")}</p> : null}
          </Card>
          <Card title="Details">
            <dl className="text-sm">
              <div className="flex justify-between gap-3 border-b border-border py-2"><dt className="text-text-3">Priority</dt><dd>{k.priority}</dd></div>
              <div className="flex justify-between gap-3 border-b border-border py-2"><dt className="text-text-3">Opened</dt><dd title={formatDateTime(k.created_at)}>{timeAgo(k.created_at)}</dd></div>
              <div className="flex justify-between gap-3 py-2"><dt className="text-text-3">Reopened</dt><dd>{k.reopen_count} time{k.reopen_count === 1 ? "" : "s"}</dd></div>
            </dl>
          </Card>
          <Card title="Change status" subtitle="Resolve above so the customer gets a summary.">
            <form action={setRequestStatus} className="space-y-2">
              <input type="hidden" name="id" value={k.id} />
              <select name="status" className={`${inputCls} w-full`} aria-label="New status">{(STATUS_CHOICES[k.status] ?? []).map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select>
              <input name="note" maxLength={500} placeholder="Note (required to escalate)" className={`${inputCls} w-full`} />
              <SubmitButton className={`${buttonCls} w-full`}>Update status</SubmitButton>
            </form>
          </Card>
          <Card title="Assignment" subtitle={k.assignee_email ? `Currently ${k.assignee_email}` : "Unassigned"}>
            <form action={assignRequest} className="space-y-2">
              <input type="hidden" name="id" value={k.id} />
              <select name="assignee" defaultValue={k.assigned_to ?? ""} className={`${inputCls} w-full`} aria-label="Assignee"><option value="">Unassigned</option>{assignees.map((p) => <option key={p.user_id} value={p.user_id}>{p.email}</option>)}</select>
              <SubmitButton className={`${ghostButtonCls} w-full`}>Save assignment</SubmitButton>
            </form>
            {me && k.assigned_to !== me.user_id ? (
              <form action={assignRequest} className="mt-2"><input type="hidden" name="id" value={k.id} /><input type="hidden" name="assignee" value={me.user_id} /><SubmitButton className={`${buttonCls} w-full`}>Assign to me</SubmitButton></form>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
